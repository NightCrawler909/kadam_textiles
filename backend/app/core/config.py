from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]


class Config(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(ROOT / ".env"), extra="ignore")
    data_dir: Path = ROOT / "data"
    environment: str = "development"
    disposable_demo: bool = False
    setup_token: str = ""
    allowed_origins: str = (
        "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:8000,http://localhost:8000"
    )
    session_hours: int = 12

    @property
    def database_url(self):
        return "sqlite:///" + (self.data_dir / "kadam.sqlite3").as_posix()

    @property
    def secure_cookie(self):
        return self.environment == "production"


config = Config()
config.data_dir.mkdir(parents=True, exist_ok=True)
