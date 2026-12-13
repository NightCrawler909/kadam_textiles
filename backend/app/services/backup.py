import sqlite3
from pathlib import Path
from datetime import datetime, timezone
from app.core.config import config
from app.database.db import engine
from app.models.entities import Base


def backup_database(label="automatic"):
    folder = config.data_dir / "backups"
    folder.mkdir(exist_ok=True)
    path = folder / (
        datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")
        + "-"
        + label
        + ".sqlite3"
    )
    with sqlite3.connect(config.data_dir / "kadam.sqlite3") as source, sqlite3.connect(
        path
    ) as target:
        source.backup(target)
    return path


def validate_backup(path: Path):
    if path.read_bytes()[:16] != b"SQLite format 3\x00":
        raise ValueError("Select a valid SQLite database backup.")
    with sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise ValueError("Backup integrity check failed.")
        if db.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("Backup contains broken relationships.")
        expected = set(Base.metadata.tables) | {"alembic_version"}
        tables = {
            r[0]
            for r in db.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            )
        }
        if tables != expected:
            raise ValueError("This is not a compatible Kadam backup.")
        if db.execute(
            "SELECT name FROM sqlite_master WHERE type IN ('trigger','view')"
        ).fetchone():
            raise ValueError("Unexpected database objects in backup.")
        if db.execute("SELECT version_num FROM alembic_version").fetchall() != [
            ("0001",)
        ]:
            raise ValueError("Backup schema version is incompatible.")
        for table in Base.metadata.sorted_tables:
            columns = {r[1] for r in db.execute(f'PRAGMA table_info("{table.name}")')}
            if columns != set(table.columns.keys()):
                raise ValueError("Backup schema does not match this application.")
        if (
            db.execute("SELECT count(*) FROM users WHERE id=1").fetchone()[0] != 1
            or db.execute("SELECT count(*) FROM users").fetchone()[0] != 1
        ):
            raise ValueError("Backup must contain exactly one administrator.")
        for name in ["company_settings", "app_settings"]:
            if db.execute(f"SELECT count(*) FROM {name} WHERE id=1").fetchone()[0] != 1:
                raise ValueError("Backup settings are missing.")
        if db.execute(
            "SELECT retention_months FROM app_settings WHERE id=1"
        ).fetchone()[0] not in (12, 24):
            raise ValueError("Invalid retention setting.")


def restore_database(path):
    validate_backup(path)
    recovery = backup_database("before-restore")
    engine.dispose()
    try:
        with sqlite3.connect(path) as source, sqlite3.connect(
            config.data_dir / "kadam.sqlite3"
        ) as target:
            source.backup(target)
            target.execute("DELETE FROM sessions")
            target.commit()
    except Exception:
        with sqlite3.connect(recovery) as source, sqlite3.connect(
            config.data_dir / "kadam.sqlite3"
        ) as target:
            source.backup(target)
        raise
    engine.dispose()
    return recovery.name
