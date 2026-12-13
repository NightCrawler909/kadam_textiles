"""Initial schema. Frozen schema snapshot for repeatable upgrades."""

from alembic import op
import sqlalchemy as sa

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "users",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("username", sa.String(60), nullable=False, unique=True),
        sa.Column("password_hash", sa.Text, nullable=False),
        sa.CheckConstraint("id = 1", name="single_administrator"),
    )
    op.create_table(
        "sessions",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("csrf", sa.String(100), nullable=False),
        sa.Column("expires", sa.DateTime, nullable=False),
    )
    op.create_table(
        "login_attempts",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("count", sa.Integer, nullable=False),
        sa.Column("until", sa.DateTime, nullable=False),
    )
    op.create_table(
        "company_settings",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(150), nullable=False),
        sa.Column("address", sa.String(400), nullable=False),
        sa.Column("telephone", sa.String(50), nullable=False),
        sa.Column("confirmed", sa.Boolean, nullable=False),
        sa.Column("use_logo", sa.Boolean, nullable=False),
    )
    op.create_table(
        "app_settings",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("retention_months", sa.Integer, nullable=False),
        sa.Column("shared_numbering", sa.Boolean, nullable=False),
        *[
            sa.Column(n, sa.Integer, nullable=False)
            for n in ["next_shared", "next_material", "next_weft"]
        ]
    )
    op.create_table(
        "outward_entries",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("gp_number", sa.String(50), nullable=False),
        sa.Column("outward_type", sa.String(10), nullable=False),
        sa.Column("date", sa.Date, nullable=False),
        sa.Column("party_name", sa.String(180), nullable=False),
        sa.Column("through", sa.String(150), nullable=False),
        sa.Column("receiver_name", sa.String(150), nullable=False),
        sa.Column("receiver_mobile", sa.String(30), nullable=False),
        sa.Column("vehicle_number", sa.String(50), nullable=False),
        sa.Column("created_at", sa.DateTime, nullable=False),
        sa.Column("updated_at", sa.DateTime, nullable=False),
        sa.Column("deleted_at", sa.DateTime, nullable=True),
    )
    for name in ["gp_number", "outward_type", "date", "party_name"]:
        op.create_index(
            "ix_outward_entries_" + name,
            "outward_entries",
            [name],
            unique=name == "gp_number",
        )
    op.create_table(
        "outward_items",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column(
            "entry_id", sa.Integer, sa.ForeignKey("outward_entries.id"), nullable=False
        ),
        sa.Column("serial_number", sa.Integer, nullable=False),
        sa.Column("description", sa.Text, nullable=False),
        *[
            sa.Column(n, sa.BigInteger, nullable=True)
            for n in ["nos", "meter", "weight"]
        ],
        sa.Column("remarks", sa.Text, nullable=False)
    )
    op.create_index("ix_outward_items_entry_id", "outward_items", ["entry_id"])
    op.create_table(
        "gate_pass_details",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column(
            "entry_id",
            sa.Integer,
            sa.ForeignKey("outward_entries.id"),
            nullable=False,
            unique=True,
        ),
        sa.Column("snapshot", sa.JSON, nullable=False),
        sa.Column("created_at", sa.DateTime, nullable=False),
    )
    op.create_table(
        "gate_pass_items",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column(
            "gate_pass_id",
            sa.Integer,
            sa.ForeignKey("gate_pass_details.id"),
            nullable=False,
        ),
        sa.Column("serial_number", sa.Integer, nullable=False),
        sa.Column("description", sa.Text, nullable=False),
        sa.Column("quantity", sa.BigInteger, nullable=True),
        sa.Column("return_type", sa.String(15), nullable=False),
        sa.Column("remark", sa.Text, nullable=False),
    )


def downgrade():
    for name in [
        "gate_pass_items",
        "gate_pass_details",
        "outward_items",
        "outward_entries",
        "app_settings",
        "company_settings",
        "login_attempts",
        "sessions",
        "users",
    ]:
        op.drop_table(name)
