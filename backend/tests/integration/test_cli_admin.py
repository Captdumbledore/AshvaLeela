from contextlib import nullcontext

import pytest
from app import cli
from app.core.security import verify_password
from app.models import User, UserRole
from sqlalchemy import select
from sqlalchemy.orm import Session
from typer.testing import CliRunner

pytestmark = pytest.mark.integration

runner = CliRunner()


def test_cli_create_admin_provisions_admin_user_securely(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(cli, "_session_scope", lambda: nullcontext(db_session))

    result = runner.invoke(
        cli.cli_app,
        [
            "create-admin",
            "--email",
            "Admin@AshvaLeela.in",
            "--full-name",
            "AshvaLeela Admin",
            "--password",
            "AdminSecret#2026",
        ],
    )
    assert result.exit_code == 0, result.output

    admin = db_session.execute(select(User).where(User.email == "admin@ashvaleela.in")).scalar_one()
    assert admin.role == UserRole.ADMIN
    assert admin.full_name == "AshvaLeela Admin"
    assert admin.password_hash != "AdminSecret#2026"
    assert verify_password("AdminSecret#2026", admin.password_hash) is True


def test_cli_create_admin_rejects_duplicate_email_and_weak_password(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(cli, "_session_scope", lambda: nullcontext(db_session))

    weak = runner.invoke(
        cli.cli_app,
        [
            "create-admin",
            "--email",
            "weak@ashvaleela.in",
            "--full-name",
            "Weak Admin",
            "--password",
            "short",
        ],
    )
    assert weak.exit_code != 0

    first = runner.invoke(
        cli.cli_app,
        [
            "create-admin",
            "--email",
            "admin2@ashvaleela.in",
            "--full-name",
            "Admin Two",
            "--password",
            "StrongAdmin#2026",
        ],
    )
    assert first.exit_code == 0

    duplicate = runner.invoke(
        cli.cli_app,
        [
            "create-admin",
            "--email",
            "ADMIN2@ashvaleela.in",
            "--full-name",
            "Admin Duplicate",
            "--password",
            "StrongAdmin#2026",
        ],
    )
    assert duplicate.exit_code != 0
