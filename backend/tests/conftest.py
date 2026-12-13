import os
import sys
import tempfile
from pathlib import Path

os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="kadam-tests-")
os.environ["DISPOSABLE_DEMO"] = "true"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.database.db import SessionLocal
from app.models.entities import Base, AppSettings, CompanySettings


@pytest.fixture
def client():
    with TestClient(app) as c:
        with SessionLocal() as db:
            for table in reversed(Base.metadata.sorted_tables):
                db.execute(table.delete())
            db.add(AppSettings(id=1))
            db.add(CompanySettings(id=1))
            db.commit()
        c.headers["X-Requested-With"] = "KadamApp"
        yield c


@pytest.fixture
def auth(client):
    result = client.post(
        "/api/auth/setup",
        json={"username": "testadmin", "password": "Test-Only-Password-2026"},
    )
    assert result.status_code == 200, result.text
    client.headers["X-CSRF-Token"] = result.json()["csrf"]
    return client
