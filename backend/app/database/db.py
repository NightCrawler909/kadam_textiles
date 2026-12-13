from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from app.core.config import config


class Base(DeclarativeBase):
    pass


engine = create_engine(
    config.database_url, connect_args={"check_same_thread": False, "timeout": 30}
)


@event.listens_for(engine, "connect")
def sqlite_config(connection, _):
    connection.execute("PRAGMA foreign_keys=ON")
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA busy_timeout=30000")


SessionLocal = sessionmaker(engine, expire_on_commit=False)


def get_db():
    with SessionLocal() as db:
        yield db
