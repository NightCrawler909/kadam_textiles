from decimal import Decimal
from io import BytesIO
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from pypdf import PdfReader
from app.core.config import config
from app.database.db import engine


def payload(kind="material", **overrides):
    return {
        "outward_type": kind,
        "date": "2026-12-13",
        "party_name": "Fictional Sunrise Mills",
        "through": "Demo carrier",
        "receiver_name": "Demo Receiver",
        "receiver_mobile": "9999999999",
        "vehicle_number": "DEMO 001",
        "items": [
            {
                "description": "Loom beam adaptor",
                "nos": "1.125",
                "meter": "25.500",
                "weight": "45.360",
                "remarks": "Return after servicing",
            },
            {
                "description": "Packing spindle",
                "nos": "6",
                "meter": None,
                "weight": "1.250",
                "remarks": "",
            },
        ],
        **overrides,
    }


def create(c, kind="material", **overrides):
    r = c.post("/api/entries", json=payload(kind, **overrides))
    assert r.status_code == 201, r.text
    return r.json()


def pass_payload(e):
    return {
        "source_updated_at": e["updated_at"],
        "items": [
            {
                "description": i["description"],
                "quantity": i["nos"],
                "return_type": "Return",
                "remark": i["remarks"],
            }
            for i in e["items"]
        ],
    }


def test_auth_and_single_admin(client):
    assert client.get("/api/entries").status_code == 401
    r = client.post(
        "/api/auth/setup",
        json={"username": "employee", "password": "Strong-test-password"},
    )
    assert r.status_code == 200
    assert (
        "HttpOnly" in r.headers["set-cookie"]
        and "SameSite=strict" in r.headers["set-cookie"]
    )
    client.headers["X-CSRF-Token"] = r.json()["csrf"]
    assert (
        client.post(
            "/api/auth/setup",
            json={"username": "other", "password": "Strong-test-password"},
        ).status_code
        == 409
    )
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    assert (
        client.post(
            "/api/auth/login",
            json={"username": "employee", "password": "Wrong-test-password"},
        ).status_code
        == 401
    )
    r = client.post(
        "/api/auth/login",
        json={"username": "employee", "password": "Strong-test-password"},
    )
    assert r.status_code == 200


def test_csrf_origin_and_bruteforce(auth):
    assert (
        auth.post(
            "/api/entries", json=payload(), headers={"X-CSRF-Token": "wrong"}
        ).status_code
        == 403
    )
    assert (
        auth.post(
            "/api/entries", json=payload(), headers={"Origin": "https://evil.example"}
        ).status_code
        == 403
    )
    for i in range(10):
        assert (
            auth.post(
                "/api/auth/login",
                json={"username": "testadmin", "password": "Wrong-test-password"},
            ).status_code
            == 401
        )
    assert (
        auth.post(
            "/api/auth/login",
            json={"username": "testadmin", "password": "Wrong-test-password"},
        ).status_code
        == 429
    )


def test_material_weft_search_edit_and_retention(auth):
    m = create(auth)
    w = create(auth, "weft", date="2026-12-12")
    assert m["gp_number"] != w["gp_number"]
    assert Decimal(m["items"][0]["weight"]) == Decimal("45.360")
    assert len(auth.get("/api/entries", params={"q": m["gp_number"]}).json()) == 1
    assert (
        len(
            auth.get(
                "/api/entries",
                params={"date_from": "2026-12-13", "date_to": "2026-12-13"},
            ).json()
        )
        == 1
    )
    assert len(auth.get("/api/entries", params={"outward_type": "weft"}).json()) == 1
    changed = payload(party_name="Fictional Edited Mills", updated_at=m["updated_at"])
    r = auth.put(f"/api/entries/{m['id']}", json=changed)
    assert r.status_code == 200, r.text
    assert auth.put(f"/api/entries/{m['id']}", json=changed).status_code == 409
    settings = auth.get("/api/settings").json()
    assert settings["preferences"]["retention_months"] == 24
    settings["preferences"]["retention_months"] = 12
    assert (
        auth.put(
            "/api/settings", json={k: settings[k] for k in ["company", "preferences"]}
        ).status_code
        == 200
    )
    assert auth.get("/api/settings").json()["preferences"]["retention_months"] == 12
    assert auth.delete(f"/api/entries/{m['id']}").status_code == 200
    assert len(auth.get("/api/entries").json()) == 1
    assert len(auth.get("/api/entries?include_deleted=true").json()) == 2
    assert auth.post(f"/api/entries/{m['id']}/restore").status_code == 200


def test_both_gate_passes_and_immutable_snapshot(auth):
    for kind in ["material", "weft"]:
        e = create(auth, kind)
        pp = pass_payload(e)
        pp["items"][0]["quantity"] = "8.5"
        pp["items"][0]["remark"] = "Custom printed remark"
        preview = auth.post(f"/api/entries/{e['id']}/gate-pass/preview", json=pp)
        assert preview.status_code == 200, preview.text
        r = auth.post(f"/api/entries/{e['id']}/gate-pass", json=pp)
        assert r.status_code == 201, r.text
        gp = r.json()
        url = f"/api/gate-passes/{gp['id']}/pdf"
        pdf = auth.get(url)
        text = "\n".join(
            p.extract_text() for p in PdfReader(BytesIO(pdf.content)).pages
        )
        for expected in [
            "KADAM GROUP OF TEXTILES",
            "Fictional Sunrise Mills",
            "8.5",
            "Custom printed remark",
            "Loom beam adaptor",
            "Return",
            "Receiver's Signature",
        ]:
            assert expected in text
        assert "45.36" not in text
        assert "GatePass_" + e["gp_number"] in pdf.headers["content-disposition"]
        assert (
            auth.get(url + "?inline=true")
            .headers["content-disposition"]
            .startswith("inline")
        )
        assert (
            auth.post(f"/api/entries/{e['id']}/gate-pass", json=pp).status_code == 409
        )
        assert (
            auth.put(
                f"/api/entries/{e['id']}",
                json=payload(
                    kind, party_name="Changed later", updated_at=e["updated_at"]
                ),
            ).status_code
            == 200
        )
        assert auth.get(url).content == pdf.content
    assert len(auth.get("/api/gate-passes").json()) == 2


def test_numbering_duplicates_and_concurrency(auth):
    with ThreadPoolExecutor(max_workers=5) as pool:
        results = list(pool.map(lambda _: create(auth), range(8)))
    assert len({e["gp_number"] for e in results}) == 8
    s = auth.get("/api/settings").json()
    s["preferences"]["next_shared"] = 1
    assert (
        auth.put(
            "/api/settings", json={k: s[k] for k in ["company", "preferences"]}
        ).status_code
        == 200
    )
    assert create(auth)["gp_number"] == "9"
    s["preferences"]["shared_numbering"] = False
    s["preferences"]["next_material"] = 117
    s["preferences"]["next_weft"] = 117
    auth.put("/api/settings", json={k: s[k] for k in ["company", "preferences"]})
    assert create(auth)["gp_number"] == "M-117"
    assert create(auth, "weft")["gp_number"] == "W-117"


def test_backup_restore_restart_and_csv(auth):
    original = create(auth, party_name="=Fictional formula")
    csv = auth.get("/api/entries/export")
    assert "'=Fictional formula" in csv.text
    backup = auth.get("/api/backup")
    assert backup.content.startswith(b"SQLite format 3")
    create(auth, "weft")
    invalid = auth.post(
        "/api/restore",
        files={"file": ("invalid.sqlite3", b"not a database")},
        data={"password": "Test-Only-Password-2026"},
    )
    assert invalid.status_code == 422
    assert len(auth.get("/api/entries").json()) == 2
    restored = auth.post(
        "/api/restore",
        files={"file": ("backup.sqlite3", backup.content)},
        data={"password": "Test-Only-Password-2026"},
    )
    assert restored.status_code == 200, restored.text
    assert auth.get("/api/entries").status_code == 401
    r = auth.post(
        "/api/auth/login",
        json={"username": "testadmin", "password": "Test-Only-Password-2026"},
    )
    assert r.status_code == 200
    auth.headers["X-CSRF-Token"] = r.json()["csrf"]
    engine.dispose()
    assert auth.get("/api/entries").json()[0]["id"] == original["id"]
    assert len(auth.get("/api/entries").json()) == 1
    assert list((config.data_dir / "backups").glob("*before-restore*"))


def test_validation_password_and_demo(auth):
    assert (
        auth.post(
            "/api/entries",
            json=payload(items=[{"description": "Invalid", "nos": "-1"}]),
        ).status_code
        == 422
    )
    assert (
        auth.post(
            "/api/entries",
            json=payload(items=[{"description": "Invalid", "nos": "0.0001"}]),
        ).status_code
        == 422
    )
    assert auth.post("/api/entries", json=payload(items=[])).status_code == 422
    assert (
        auth.post(
            "/api/auth/password",
            json={"current_password": "wrong", "new_password": "New-test-password"},
        ).status_code
        == 400
    )
    r = auth.post(
        "/api/auth/password",
        json={
            "current_password": "Test-Only-Password-2026",
            "new_password": "New-test-password",
        },
    )
    assert r.status_code == 200
    auth.headers["X-CSRF-Token"] = r.json()["csrf"]
    assert auth.post("/api/demo/seed").status_code == 200
    assert len(auth.get("/api/entries").json()) == 8
    assert auth.post("/api/demo/seed").status_code == 409


def test_pdf_long_rows_pagination(auth):
    items = [
        {
            "description": ("Fictional cotton yarn with extended specification " * 17)
            + str(i),
            "nos": "2.500",
            "remarks": "Handle carefully " * 35,
        }
        for i in range(35)
    ]
    e = create(auth, "weft", items=items)
    r = auth.post(f"/api/entries/{e['id']}/gate-pass/preview", json=pass_payload(e))
    assert r.status_code == 200, r.text
    reader = PdfReader(BytesIO(r.content))
    assert len(reader.pages) > 2
    for p in reader.pages:
        assert "Customer Copy" in p.extract_text()
        assert "Receiver's Signature" in p.extract_text()
    assert "35" in reader.pages[-1].extract_text()


def test_confirmed_company_required_outside_demo(auth, monkeypatch):
    monkeypatch.setattr(config, "disposable_demo", False)
    e = create(auth)
    assert (
        auth.post(f"/api/entries/{e['id']}/gate-pass", json=pass_payload(e)).status_code
        == 422
    )
    s = auth.get("/api/settings").json()
    s["company"].update(
        address="Fictional Industrial Estate, Demo City",
        telephone="000-000-0000",
        confirmed=True,
    )
    assert (
        auth.put(
            "/api/settings", json={k: s[k] for k in ["company", "preferences"]}
        ).status_code
        == 200
    )
    assert (
        auth.post(f"/api/entries/{e['id']}/gate-pass", json=pass_payload(e)).status_code
        == 201
    )
