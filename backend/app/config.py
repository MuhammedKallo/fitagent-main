import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]


@dataclass(frozen=True)
class Settings:
    database_url: str
    cors_origins: tuple[str, ...] = ("http://localhost:8081", "http://127.0.0.1:8081")
    session_days: int = 30
    groq_api_key: str = field(default="", repr=False)
    groq_model: str = "openai/gpt-oss-20b"
    groq_timeout_seconds: float = 20

    groq_candidate_limit: int = 12
    groq_search_tokens: int = 1024
    groq_schedule_tokens: int = 2048
    groq_validate_tokens: int = 1024
    groq_history_tokens: int = 512
    groq_final_tokens: int = 512

    def __post_init__(self):
        if type(self.groq_candidate_limit) is not int or not 3 <= self.groq_candidate_limit <= 50:
            raise ValueError("GROQ_CANDIDATE_LIMIT must be between 3 and 50.")
        for name in ("search", "schedule", "validate", "history", "final"):
            value = getattr(self, f"groq_{name}_tokens")
            if type(value) is not int or not 128 <= value <= 8192:
                raise ValueError(f"GROQ_{name.upper()}_TOKENS must be between 128 and 8192.")

    def completion_budgets(self) -> dict[str, int]:
        return {"search_exercises": self.groq_search_tokens,
                "create_workout_schedule": self.groq_schedule_tokens,
                "validate_workout_plan": self.groq_validate_tokens,
                "get_workout_progress": self.groq_history_tokens,
                "final": self.groq_final_tokens}

    @classmethod
    def from_env(cls):
        load_dotenv(BACKEND_DIR / ".env", override=False)
        origins = tuple(x.strip() for x in os.getenv(
            "CORS_ORIGINS", "http://localhost:8081,http://127.0.0.1:8081"
        ).split(",") if x.strip())
        for origin in origins:
            url = urlsplit(origin)
            if url.scheme not in ("http", "https") or not url.hostname or url.path or url.query or url.fragment or url.username:
                raise ValueError("CORS_ORIGINS must contain explicit HTTP origins without paths.")
        days = int(os.getenv("SESSION_DAYS", "30"))
        if not 1 <= days <= 365:
            raise ValueError("SESSION_DAYS must be between 1 and 365.")
        timeout = float(os.getenv("GROQ_TIMEOUT_SECONDS", "20"))
        if not 1 <= timeout <= 60:
            raise ValueError("GROQ_TIMEOUT_SECONDS must be between 1 and 60.")
        return cls(
            database_url=os.getenv("DATABASE_URL", f"sqlite:///{BACKEND_DIR / 'data' / 'fitagent.sqlite3'}"),
            cors_origins=origins,
            session_days=days,
            groq_api_key=os.getenv("GROQ_API_KEY", "").strip(),
            groq_model=os.getenv("GROQ_MODEL", "openai/gpt-oss-20b").strip(),
            groq_timeout_seconds=timeout,
            groq_candidate_limit=int(os.getenv("GROQ_CANDIDATE_LIMIT", "12")),
            groq_search_tokens=int(os.getenv("GROQ_SEARCH_TOKENS", "1024")),
            groq_schedule_tokens=int(os.getenv("GROQ_SCHEDULE_TOKENS", "2048")),
            groq_validate_tokens=int(os.getenv("GROQ_VALIDATE_TOKENS", "1024")),
            groq_history_tokens=int(os.getenv("GROQ_HISTORY_TOKENS", "512")),
            groq_final_tokens=int(os.getenv("GROQ_FINAL_TOKENS", "512")),
        )
