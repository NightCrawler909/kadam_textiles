from datetime import datetime, timezone, date
from decimal import Decimal
from sqlalchemy import (
    Integer,
    String,
    Text,
    Boolean,
    ForeignKey,
    Date,
    DateTime,
    JSON,
    CheckConstraint,
    BigInteger,
)
from sqlalchemy.types import TypeDecorator
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database.db import Base


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class DecimalQuantity(TypeDecorator):
    """Exact decimal quantity: integer thousandths in SQLite, never binary float."""

    impl = BigInteger
    cache_ok = True

    def process_bind_param(self, value, dialect):
        return None if value is None else int(Decimal(str(value)) * 1000)

    def process_result_value(self, value, dialect):
        return None if value is None else Decimal(value) / Decimal(1000)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint("id = 1", name="single_administrator"),)
    id: Mapped[int] = mapped_column(primary_key=True, default=1)
    username: Mapped[str] = mapped_column(String(60), unique=True)
    password_hash: Mapped[str] = mapped_column(Text)


class Session(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    csrf: Mapped[str] = mapped_column(String(100))
    expires: Mapped[datetime] = mapped_column(DateTime)


class LoginAttempt(Base):
    __tablename__ = "login_attempts"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    count: Mapped[int] = mapped_column(default=0)
    until: Mapped[datetime] = mapped_column(DateTime)


class CompanySettings(Base):
    __tablename__ = "company_settings"
    id: Mapped[int] = mapped_column(primary_key=True, default=1)
    name: Mapped[str] = mapped_column(String(150), default="Kadam Group of Textiles")
    address: Mapped[str] = mapped_column(String(400), default="")
    telephone: Mapped[str] = mapped_column(String(50), default="")
    confirmed: Mapped[bool] = mapped_column(Boolean, default=False)
    use_logo: Mapped[bool] = mapped_column(Boolean, default=True)


class AppSettings(Base):
    __tablename__ = "app_settings"
    id: Mapped[int] = mapped_column(primary_key=True, default=1)
    retention_months: Mapped[int] = mapped_column(default=24)
    shared_numbering: Mapped[bool] = mapped_column(Boolean, default=True)
    next_shared: Mapped[int] = mapped_column(default=1)
    next_material: Mapped[int] = mapped_column(default=1)
    next_weft: Mapped[int] = mapped_column(default=1)


class OutwardEntry(Base):
    __tablename__ = "outward_entries"
    id: Mapped[int] = mapped_column(primary_key=True)
    gp_number: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    outward_type: Mapped[str] = mapped_column(String(10), index=True)
    date: Mapped[date] = mapped_column(Date, index=True)
    party_name: Mapped[str] = mapped_column(String(180), index=True)
    through: Mapped[str] = mapped_column(String(150), default="")
    receiver_name: Mapped[str] = mapped_column(String(150), default="")
    receiver_mobile: Mapped[str] = mapped_column(String(30), default="")
    vehicle_number: Mapped[str] = mapped_column(String(50), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    items: Mapped[list["OutwardItem"]] = relationship(
        cascade="all, delete-orphan", order_by="OutwardItem.serial_number"
    )


class OutwardItem(Base):
    __tablename__ = "outward_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    entry_id: Mapped[int] = mapped_column(ForeignKey("outward_entries.id"), index=True)
    serial_number: Mapped[int] = mapped_column(Integer)
    description: Mapped[str] = mapped_column(Text)
    nos: Mapped[Decimal | None] = mapped_column(DecimalQuantity, nullable=True)
    meter: Mapped[Decimal | None] = mapped_column(DecimalQuantity, nullable=True)
    weight: Mapped[Decimal | None] = mapped_column(DecimalQuantity, nullable=True)
    remarks: Mapped[str] = mapped_column(Text, default="")


class GatePass(Base):
    __tablename__ = "gate_pass_details"
    id: Mapped[int] = mapped_column(primary_key=True)
    entry_id: Mapped[int] = mapped_column(ForeignKey("outward_entries.id"), unique=True)
    snapshot: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    items: Mapped[list["GatePassItem"]] = relationship(
        cascade="all, delete-orphan", order_by="GatePassItem.serial_number"
    )


class GatePassItem(Base):
    __tablename__ = "gate_pass_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    gate_pass_id: Mapped[int] = mapped_column(ForeignKey("gate_pass_details.id"))
    serial_number: Mapped[int] = mapped_column(Integer)
    description: Mapped[str] = mapped_column(Text)
    quantity: Mapped[Decimal | None] = mapped_column(DecimalQuantity, nullable=True)
    return_type: Mapped[str] = mapped_column(String(15))
    remark: Mapped[str] = mapped_column(Text, default="")
