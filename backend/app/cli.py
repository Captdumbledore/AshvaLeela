from collections.abc import Generator
from contextlib import contextmanager

import typer
from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.exceptions import AppError
from app.services import auth_service

cli_app = typer.Typer(help="AshvaLeela administrative CLI.")
_email_adapter = TypeAdapter(EmailStr)


@cli_app.callback()
def main() -> None:
    """AshvaLeela administrative CLI commands."""


@contextmanager
def _session_scope() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        if db.in_transaction():
            db.rollback()
        db.close()


@cli_app.command("create-admin")
def create_admin(
    email: str = typer.Option(..., "--email", help="Administrator email address."),
    full_name: str = typer.Option(..., "--full-name", help="Administrator full name."),
    password: str = typer.Option(
        ...,
        "--password",
        prompt=True,
        hide_input=True,
        confirmation_prompt=True,
        help="Administrator password (minimum 8 characters).",
    ),
    phone: str | None = typer.Option(None, "--phone", help="Optional phone number."),
) -> None:
    """Provision an initial ADMIN account outside public registration."""
    try:
        validated_email = str(_email_adapter.validate_python(email.strip()))
    except ValidationError as exc:
        typer.echo(f"Error: Invalid email address ({exc.errors()[0]['msg']}).", err=True)
        raise typer.Exit(code=1) from exc

    with _session_scope() as db:
        try:
            admin = auth_service.provision_admin(
                db,
                full_name=full_name,
                email=validated_email,
                password=password,
                phone=phone,
            )
        except AppError as exc:
            typer.echo(f"Error [{exc.code}]: {exc.detail}", err=True)
            raise typer.Exit(code=1) from exc

    typer.echo(f"Provisioned ADMIN user {admin.email} (id={admin.id}).")


if __name__ == "__main__":
    cli_app()
