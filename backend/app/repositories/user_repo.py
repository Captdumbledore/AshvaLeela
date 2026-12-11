import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.enums import UserRole
from app.models.user import User


def normalize_email(email: str) -> str:
    """Normalize email addresses consistently for lookup and storage."""
    return email.strip().lower()


def get_by_id(db: Session, user_id: uuid.UUID) -> User | None:
    """Fetch a user by primary key."""
    return db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()


def get_by_email(db: Session, email: str) -> User | None:
    """Fetch a user by normalized case-insensitive email address."""
    normalized = normalize_email(email)
    return db.execute(select(User).where(func.lower(User.email) == normalized)).scalar_one_or_none()


def create(
    db: Session,
    *,
    full_name: str,
    email: str,
    password_hash: str,
    role: UserRole,
    phone: str | None = None,
) -> User:
    """Insert a new user record and flush to obtain database defaults."""
    user = User(
        full_name=full_name,
        email=normalize_email(email),
        phone=phone,
        password_hash=password_hash,
        role=role,
    )
    db.add(user)
    db.flush()
    return user
