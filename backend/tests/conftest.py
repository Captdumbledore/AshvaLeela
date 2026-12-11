from collections.abc import Generator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from app import models  # noqa: F401
from app.core.config import get_settings
from app.core.database import get_db
from app.main import app
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker


@pytest.fixture(scope="session")
def test_engine():
    """Create a SQLAlchemy engine bound to the PostgreSQL test database."""
    settings = get_settings()
    db_url = settings.TEST_DATABASE_URL or settings.DATABASE_URL
    engine = create_engine(db_url, pool_pre_ping=True, future=True)
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    yield engine
    engine.dispose()


@pytest.fixture(scope="session")
def setup_test_schema(test_engine):
    """Apply Alembic migrations to the test database for the test session."""
    settings = get_settings()
    db_url = settings.TEST_DATABASE_URL or settings.DATABASE_URL
    backend_dir = Path(__file__).resolve().parent.parent
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("path_separator", "os")
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")
    yield


@pytest.fixture()
def db_session(test_engine, setup_test_schema) -> Generator[Session, None, None]:
    """Provide an isolated SQLAlchemy session wrapped in a rolled-back outer transaction."""
    connection = test_engine.connect()
    outer_tx = connection.begin()
    session_factory = sessionmaker(
        bind=connection,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
        join_transaction_mode="create_savepoint",
    )
    session = session_factory()
    try:
        yield session
    finally:
        session.close()
        outer_tx.rollback()
        connection.close()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient wired to the isolated test DB session."""

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def committed_session_factory(test_engine, setup_test_schema):
    """Provide a real committed sessionmaker for multi-threaded concurrency tests."""
    return sessionmaker(
        bind=test_engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )
