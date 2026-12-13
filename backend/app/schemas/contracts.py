from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Text = Annotated[str, StringConstraints(strip_whitespace=True, max_length=150)]
Quantity = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=3)]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Credentials(Contract):
    username: Annotated[
        str,
        StringConstraints(min_length=3, max_length=60, pattern=r"^[a-zA-Z0-9_.-]+$"),
    ]
    password: str = Field(min_length=12, max_length=128)
    setup_token: str = Field(default="", max_length=200)


class PasswordChange(Contract):
    current_password: str = Field(max_length=128)
    new_password: str = Field(min_length=12, max_length=128)


class Item(Contract):
    description: str = Field(min_length=1, max_length=1000)
    nos: Quantity | None = None
    meter: Quantity | None = None
    weight: Quantity | None = None
    remarks: str = Field(default="", max_length=1000)


class Entry(Contract):
    outward_type: Literal["material", "weft"]
    date: date
    party_name: str = Field(min_length=1, max_length=180)
    through: Text = ""
    receiver_name: Text = ""
    receiver_mobile: str = Field(default="", max_length=30, pattern=r"^[0-9+() \-]*$")
    vehicle_number: str = Field(default="", max_length=50)
    items: list[Item] = Field(min_length=1, max_length=200)
    updated_at: str | None = None


class PassItem(Contract):
    description: str = Field(min_length=1, max_length=1000)
    quantity: Quantity | None = None
    return_type: Literal["Return", "Non-Return"]
    remark: str = Field(default="", max_length=1000)


class PassInput(Contract):
    items: list[PassItem] = Field(min_length=1, max_length=200)
    source_updated_at: str


class Company(Contract):
    name: str = Field(min_length=1, max_length=150)
    address: str = Field(max_length=400)
    telephone: str = Field(max_length=50)
    confirmed: bool
    use_logo: bool = True


class Preferences(Contract):
    retention_months: Literal[12, 24] = 24
    shared_numbering: bool = True
    next_shared: int = Field(ge=1, le=999999999)
    next_material: int = Field(ge=1, le=999999999)
    next_weft: int = Field(ge=1, le=999999999)


class SettingsInput(Contract):
    company: Company
    preferences: Preferences
