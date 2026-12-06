from pathlib import Path

from fastapi import Request
from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from .models import Base


class Database:
    def __init__(self, url: str):
        parsed = make_url(url)
        if parsed.drivername != "sqlite":
            raise ValueError("This local demo supports SQLite only.")
        if parsed.database and parsed.database != ":memory:":
            Path(parsed.database).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)
        options = {"poolclass": StaticPool} if parsed.database in (None, "", ":memory:") else {}
        self.engine = create_engine(url, connect_args={"check_same_thread": False, "timeout": 10}, **options)

        @event.listens_for(self.engine, "connect")
        def configure_sqlite(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

        self.sessions = sessionmaker(self.engine, expire_on_commit=False)

    def prepare(self):
        # Additive, idempotent table bootstrap; existing tables/data are preserved.
        # Column changes still require an explicit migration in a future stage.
        Base.metadata.create_all(self.engine)
        from .plan_versions import bootstrap_plan_states
        with self.sessions() as db:
            bootstrap_plan_states(db)
            db.commit()


def get_db(request: Request):
    with request.app.state.database.sessions() as session:
        yield session


def init_db():
    from .config import Settings

    database = Database(Settings.from_env().database_url)
    database.prepare()
    database.engine.dispose()
    print("FitAgent tables ready (existing records preserved).")


if __name__ == "__main__":
    init_db()
