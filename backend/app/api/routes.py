from decimal import Decimal
import csv
import io
import secrets
import tempfile
from datetime import date, timedelta
from pathlib import Path
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Request,
    Response,
    UploadFile,
    File,
    Form,
)
from fastapi.encoders import jsonable_encoder
from sqlalchemy import select, func, or_, delete
from sqlalchemy.orm import Session as DBSession
from app.database.db import get_db, SessionLocal
from app.models.entities import (
    User,
    Session,
    CompanySettings,
    AppSettings,
    OutwardEntry,
    OutwardItem,
    GatePass,
    GatePassItem,
    now,
)
from app.schemas.contracts import (
    Credentials,
    PasswordChange,
    Entry,
    PassInput,
    SettingsInput,
)
from app.core.security import (
    current_session,
    hasher,
    verify,
    dummy_hash,
    rate_limit,
    new_session,
)
from app.core.config import config
from app.pdf.gate_pass import render_pdf
from app.services.backup import backup_database, restore_database

router = APIRouter(prefix="/api")
protected = APIRouter(dependencies=[Depends(current_session)])


def object_data(obj, exclude=()):
    return {
        c.name: (
            str(getattr(obj, c.name))
            if isinstance(getattr(obj, c.name), Decimal)
            else getattr(obj, c.name)
        )
        for c in obj.__table__.columns
        if c.name not in exclude
    }


def entry_data(db, entry):
    data = object_data(entry)
    data["items"] = [object_data(i, ("id", "entry_id")) for i in entry.items]
    data["gate_pass_id"] = db.scalar(
        select(GatePass.id).where(GatePass.entry_id == entry.id)
    )
    return data


def find_entry(db, id):
    entry = db.get(OutwardEntry, id)
    if not entry:
        raise HTTPException(404, "Outward record not found.")
    return entry


@router.get("/health")
def health(db: DBSession = Depends(get_db)):
    db.execute(select(1))
    return {"status": "ok"}


@router.get("/auth/status")
def status(db: DBSession = Depends(get_db)):
    return {
        "setup_required": db.get(User, 1) is None,
        "demo": config.disposable_demo,
        "setup_token_required": bool(config.setup_token),
    }


@router.post("/auth/setup")
def setup(
    payload: Credentials,
    request: Request,
    response: Response,
    db: DBSession = Depends(get_db),
):
    rate_limit(db, request, "setup")
    if db.get(User, 1):
        raise HTTPException(
            409, "The administrator is already configured. Please log in."
        )
    if config.setup_token:
        if not secrets.compare_digest(payload.setup_token, config.setup_token):
            raise HTTPException(403, "Invalid setup token.")
    elif request.client.host not in ("127.0.0.1", "::1", "testclient"):
        raise HTTPException(403, "Configure a setup token before remote setup.")
    db.add(
        User(
            id=1, username=payload.username, password_hash=hasher.hash(payload.password)
        )
    )
    db.commit()
    return new_session(db, response)


@router.post("/auth/login")
def login(
    payload: Credentials,
    request: Request,
    response: Response,
    db: DBSession = Depends(get_db),
):
    attempt = rate_limit(db, request)
    user = db.get(User, 1)
    valid = verify(payload.password, user.password_hash if user else dummy_hash)
    if not valid or not user or user.username != payload.username:
        raise HTTPException(401, "Incorrect username or password.")
    attempt.count = 0
    db.execute(delete(Session).where(Session.expires < now()))
    db.commit()
    return new_session(db, response)


@router.get("/auth/me")
def me(session=Depends(current_session), db: DBSession = Depends(get_db)):
    return {"username": db.get(User, 1).username, "csrf": session.csrf}


@protected.post("/auth/logout")
def logout(
    response: Response,
    session=Depends(current_session),
    db: DBSession = Depends(get_db),
):
    db.delete(session)
    db.commit()
    response.delete_cookie("kadam_session")
    return {"ok": True}


@protected.post("/auth/password")
def password(
    payload: PasswordChange,
    request: Request,
    response: Response,
    db: DBSession = Depends(get_db),
):
    rate_limit(db, request, "password")
    user = db.get(User, 1)
    if not verify(payload.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect.")
    user.password_hash = hasher.hash(payload.new_password)
    db.execute(delete(Session))
    db.commit()
    return new_session(db, response)


@protected.get("/settings")
def settings(db: DBSession = Depends(get_db)):
    preferences = db.get(AppSettings, 1)
    cutoff = date.today() - timedelta(days=preferences.retention_months * 30.4375)
    return {
        "company": object_data(db.get(CompanySettings, 1), ("id",)),
        "preferences": object_data(preferences, ("id",)),
        "retention_review_count": db.scalar(
            select(func.count())
            .select_from(OutwardEntry)
            .where(OutwardEntry.date < cutoff)
        ),
        "demo": config.disposable_demo,
    }


@protected.put("/settings")
def save_settings(payload: SettingsInput, db: DBSession = Depends(get_db)):
    if payload.company.confirmed and (
        not payload.company.address or not payload.company.telephone
    ):
        raise HTTPException(
            422,
            "Enter the factory address and telephone before confirming issuer details.",
        )
    for obj, values in [
        (db.get(CompanySettings, 1), payload.company),
        (db.get(AppSettings, 1), payload.preferences),
    ]:
        for k, v in values.model_dump().items():
            setattr(obj, k, v)
    db.commit()
    return settings(db)


def filtered_query(
    q="",
    outward_type="",
    date_from: date | None = None,
    date_to: date | None = None,
    sort="newest",
    include_deleted=False,
):
    query = select(OutwardEntry)
    if not include_deleted:
        query = query.where(OutwardEntry.deleted_at.is_(None))
    if q:
        query = query.where(
            or_(
                OutwardEntry.gp_number.contains(q, autoescape=True),
                OutwardEntry.party_name.icontains(q, autoescape=True),
            )
        )
    if outward_type:
        query = query.where(OutwardEntry.outward_type == outward_type)
    if date_from:
        query = query.where(OutwardEntry.date >= date_from)
    if date_to:
        query = query.where(OutwardEntry.date <= date_to)
    return query.order_by(
        OutwardEntry.date.asc() if sort == "oldest" else OutwardEntry.date.desc(),
        OutwardEntry.id.asc() if sort == "oldest" else OutwardEntry.id.desc(),
    )


@protected.get("/entries")
def entries(
    q: str = "",
    outward_type: str = "",
    date_from: date | None = None,
    date_to: date | None = None,
    sort: str = "newest",
    include_deleted: bool = False,
    db: DBSession = Depends(get_db),
):
    return [
        entry_data(db, e)
        for e in db.scalars(
            filtered_query(q, outward_type, date_from, date_to, sort, include_deleted)
        ).all()
    ]


@protected.get("/entries/export")
def export(
    q: str = "",
    outward_type: str = "",
    date_from: date | None = None,
    date_to: date | None = None,
    sort: str = "newest",
    db: DBSession = Depends(get_db),
):
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow(
        [
            "GP No.",
            "Type",
            "Date",
            "Party Name",
            "Through",
            "Receiver Name",
            "Mobile",
            "Vehicle",
            "Sr. No.",
            "Description",
            "Nos.",
            "Meter",
            "Weight",
            "Remarks",
        ]
    )

    def safe(value):
        text = str(value) if value is not None else ""
        return (
            "'" + text
            if text.lstrip().startswith(("=", "+", "-", "@", "\t", "\r"))
            else text
        )

    for e in db.scalars(filtered_query(q, outward_type, date_from, date_to, sort)):
        for i in e.items:
            writer.writerow(
                [
                    safe(v)
                    for v in [
                        e.gp_number,
                        e.outward_type,
                        e.date,
                        e.party_name,
                        e.through,
                        e.receiver_name,
                        e.receiver_mobile,
                        e.vehicle_number,
                        i.serial_number,
                        i.description,
                        i.nos,
                        i.meter,
                        i.weight,
                        i.remarks,
                    ]
                ]
            )
    return Response(
        "\ufeff" + stream.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="Outward_Records.csv"'},
    )


def allocate_number(db, kind):
    settings = db.get(AppSettings, 1)
    key = "next_shared" if settings.shared_numbering else "next_" + kind
    prefix = "" if settings.shared_numbering else ("M-" if kind == "material" else "W-")
    number = getattr(settings, key)
    while db.scalar(
        select(OutwardEntry.id).where(OutwardEntry.gp_number == prefix + str(number))
    ):
        number += 1
    setattr(settings, key, number + 1)
    return prefix + str(number)


@protected.post("/entries", status_code=201)
def create_entry(payload: Entry, db: DBSession = Depends(get_db)):
    e = OutwardEntry(
        gp_number=allocate_number(db, payload.outward_type),
        **payload.model_dump(exclude={"items", "updated_at"}),
    )
    e.items = [
        OutwardItem(serial_number=n, **i.model_dump())
        for n, i in enumerate(payload.items, 1)
    ]
    db.add(e)
    db.commit()
    return entry_data(db, e)


@protected.get("/entries/{id}")
def get_entry(id: int, db: DBSession = Depends(get_db)):
    return entry_data(db, find_entry(db, id))


@protected.put("/entries/{id}")
def update_entry(id: int, payload: Entry, db: DBSession = Depends(get_db)):
    e = find_entry(db, id)
    if e.deleted_at:
        raise HTTPException(409, "Restore the deleted record before editing.")
    if payload.updated_at != e.updated_at.isoformat():
        raise HTTPException(
            409,
            "This record changed. Reload before editing to avoid overwriting newer changes.",
        )
    if payload.outward_type != e.outward_type:
        raise HTTPException(422, "The outward type cannot be changed.")
    for k, v in payload.model_dump(exclude={"items", "updated_at"}).items():
        setattr(e, k, v)
    e.items = [
        OutwardItem(serial_number=n, **i.model_dump())
        for n, i in enumerate(payload.items, 1)
    ]
    e.updated_at = now()
    db.commit()
    return entry_data(db, e)


@protected.delete("/entries/{id}")
def delete_entry(id: int, db: DBSession = Depends(get_db)):
    e = find_entry(db, id)
    e.deleted_at = now()
    db.commit()
    return {"ok": True}


@protected.post("/entries/{id}/restore")
def undelete_entry(id: int, db: DBSession = Depends(get_db)):
    e = find_entry(db, id)
    e.deleted_at = None
    db.commit()
    return entry_data(db, e)


def pass_data(p):
    return {
        **object_data(p),
        "items": [object_data(i, ("id", "gate_pass_id")) for i in p.items],
    }


@protected.get("/gate-passes")
def history(db: DBSession = Depends(get_db)):
    return [
        pass_data(p)
        for p in db.scalars(select(GatePass).order_by(GatePass.created_at.desc()))
    ]


def make_snapshot(db, e):
    company = db.get(CompanySettings, 1)
    if not company.confirmed and not config.disposable_demo:
        raise HTTPException(
            422,
            "Confirm issuer company details in Settings before generating a gate pass.",
        )
    return {
        "gp_number": e.gp_number,
        "date": e.date.isoformat(),
        "party_name": e.party_name,
        "receiver_name": e.receiver_name,
        "outward_type": e.outward_type,
        "source_updated_at": e.updated_at.isoformat(),
        "company": object_data(company, ("id",)),
        "demo": config.disposable_demo,
    }


@protected.post("/entries/{id}/gate-pass/preview")
def preview(id: int, payload: PassInput, db: DBSession = Depends(get_db)):
    e = find_entry(db, id)
    if payload.source_updated_at != e.updated_at.isoformat():
        raise HTTPException(409, "The outward record changed. Reload the preview.")
    return Response(
        render_pdf(make_snapshot(db, e), payload.model_dump(mode="json")["items"]),
        media_type="application/pdf",
    )


@protected.post("/entries/{id}/gate-pass", status_code=201)
def generate(id: int, payload: PassInput, db: DBSession = Depends(get_db)):
    e = find_entry(db, id)
    if e.deleted_at:
        raise HTTPException(409, "Restore this outward record first.")
    if db.scalar(select(GatePass.id).where(GatePass.entry_id == id)):
        raise HTTPException(
            409,
            "This gate pass has already been issued. Download the saved copy from history.",
        )
    if payload.source_updated_at != e.updated_at.isoformat():
        raise HTTPException(409, "The outward record changed. Reload the preview.")
    p = GatePass(entry_id=id, snapshot=make_snapshot(db, e))
    p.items = [
        GatePassItem(serial_number=n, **i.model_dump())
        for n, i in enumerate(payload.items, 1)
    ]
    render_pdf(p.snapshot, payload.model_dump(mode="json")["items"])
    db.add(p)
    db.commit()
    return pass_data(p)


@protected.get("/gate-passes/{id}/pdf")
def download(id: int, inline: bool = False, db: DBSession = Depends(get_db)):
    p = db.get(GatePass, id)
    if not p:
        raise HTTPException(404, "Gate pass not found.")
    values = [
        {
            **object_data(i),
            "quantity": str(i.quantity) if i.quantity is not None else None,
        }
        for i in p.items
    ]
    filename = f"GatePass_{p.snapshot['gp_number']}_{p.snapshot['date']}.pdf"
    return Response(
        render_pdf(p.snapshot, values),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'{"inline" if inline else "attachment"}; filename="{filename}"'
        },
    )


@protected.get("/dashboard")
def dashboard(db: DBSession = Depends(get_db)):
    count = lambda kind: db.scalar(
        select(func.count())
        .select_from(OutwardEntry)
        .where(OutwardEntry.outward_type == kind, OutwardEntry.deleted_at.is_(None))
    )
    return {
        "material": count("material"),
        "weft": count("weft"),
        "gate_passes": db.scalar(select(func.count()).select_from(GatePass)),
        "recent_entries": [
            entry_data(db, e) for e in db.scalars(filtered_query().limit(5))
        ],
        "recent_passes": [
            pass_data(p)
            for p in db.scalars(
                select(GatePass).order_by(GatePass.created_at.desc()).limit(4)
            )
        ],
    }


@protected.get("/backup")
def backup():
    path = backup_database("manual")
    return Response(
        path.read_bytes(),
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{path.name}"'},
    )


@protected.post("/restore")
async def restore(
    file: UploadFile = File(...),
    password: str = Form(...),
    session=Depends(current_session),
):
    with SessionLocal() as db:
        if not verify(password, db.get(User, 1).password_hash):
            raise HTTPException(403, "Current password is incorrect.")
    content = await file.read(50 * 1024 * 1024 + 1)
    if len(content) > 50 * 1024 * 1024:
        raise HTTPException(413, "Backups must be smaller than 50 MB.")
    with tempfile.NamedTemporaryFile(
        dir=config.data_dir, suffix=".sqlite3", delete=False
    ) as f:
        f.write(content)
        path = Path(f.name)
    try:
        recovery = restore_database(path)
    except (ValueError, Exception) as exc:
        if isinstance(exc, ValueError):
            raise HTTPException(422, str(exc))
        raise HTTPException(
            422, "Backup could not be restored. The file is invalid or incompatible."
        )
    finally:
        path.unlink(missing_ok=True)
    return {
        "ok": True,
        "recovery_backup": recovery,
        "message": "Restored successfully. Log in with the credentials stored in this backup.",
    }


@protected.post("/demo/seed")
def seed(db: DBSession = Depends(get_db)):
    if not config.disposable_demo:
        raise HTTPException(403, "Sample records are available only in demo mode.")
    if db.scalar(select(func.count()).select_from(OutwardEntry)):
        raise HTTPException(
            409, "Sample records can be added only to an empty register."
        )
    for index in range(8):
        kind = "material" if index % 2 == 0 else "weft"
        payload = Entry(
            outward_type=kind,
            date=date.today() - timedelta(days=index),
            party_name=[
                "Demo • Sunrise Weaving",
                "Demo • Lotus Fabrics",
                "Demo • Silverline Mills",
            ][index % 3],
            through="Demo carrier",
            receiver_name="Sample Receiver",
            vehicle_number="DEMO VEHICLE",
            items=[
                {
                    "description": (
                        "Loom spare assembly"
                        if kind == "material"
                        else "Cotton yarn 40s"
                    ),
                    "nos": "2",
                    "meter": None,
                    "weight": "45.360",
                    "remarks": "Fictional sample for client review",
                },
                {
                    "description": "Packing accessories",
                    "nos": "5",
                    "meter": None,
                    "weight": "1.250",
                    "remarks": "",
                },
            ],
        )
        create_entry(payload, db)
    return {"ok": True}


router.include_router(protected)
