from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import BadRequestError, ConflictError, UnauthorizedError
from app.core.security import create_access_token, hash_password, verify_password
from app.models.enums import UserRole
from app.models.user import User
from app.repositories import user_repo
from app.schemas.auth import LoginRequest, RegisterRequest, UpdateProfileRequest

# Precomputed dummy Argon2 hash used when login email does not exist to equalize timing.
_DUMMY_HASH = hash_password("ashvaleela-timing-dummy-secret")


def _create_user_with_role(
    db: Session,
    *,
    full_name: str,
    email: str,
    password: str,
    role: UserRole,
    phone: str | None = None,
) -> User:
    normalized_email = user_repo.normalize_email(email)
    if user_repo.get_by_email(db, normalized_email) is not None:
        raise ConflictError("An account with this email already exists.", code="EMAIL_EXISTS")

    try:
        user = user_repo.create(
            db,
            full_name=full_name.strip(),
            email=normalized_email,
            phone=phone,
            password_hash=hash_password(password),
            role=role,
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError(
            "An account with this email already exists.",
            code="EMAIL_EXISTS",
        ) from exc
    except Exception:
        db.rollback()
        raise
    return user


def register_customer(db: Session, payload: RegisterRequest) -> tuple[User, str]:
    """Register a new customer account (never permits ADMIN) and return (user, token)."""
    user = _create_user_with_role(
        db,
        full_name=payload.full_name,
        email=payload.email,
        password=payload.password,
        role=UserRole.CUSTOMER,
        phone=payload.phone,
    )
    token = create_access_token(subject=str(user.id), role=user.role.value)
    return user, token


def authenticate_user(db: Session, payload: LoginRequest) -> tuple[User, str]:
    """Verify credentials and return (user, jwt_token) or raise UnauthorizedError."""
    user = user_repo.get_by_email(db, payload.email)
    if user is None:
        verify_password(payload.password, _DUMMY_HASH)
        raise UnauthorizedError("Invalid email or password.", code="INVALID_CREDENTIALS")

    if not verify_password(payload.password, user.password_hash):
        raise UnauthorizedError("Invalid email or password.", code="INVALID_CREDENTIALS")

    token = create_access_token(subject=str(user.id), role=user.role.value)
    return user, token


def provision_admin(
    db: Session,
    *,
    full_name: str,
    email: str,
    password: str,
    phone: str | None = None,
) -> User:
    """Provision an ADMIN user via trusted backend CLI only."""
    cleaned_name = full_name.strip()
    if not cleaned_name:
        raise BadRequestError("Full name cannot be blank.", code="INVALID_INPUT")
    if len(password) < 8:
        raise BadRequestError(
            "Password must be at least 8 characters long.",
            code="WEAK_PASSWORD",
        )
    return _create_user_with_role(
        db,
        full_name=cleaned_name,
        email=email,
        password=password,
        role=UserRole.ADMIN,
        phone=phone,
    )


def update_user_profile(
    db: Session,
    *,
    user: User,
    payload: UpdateProfileRequest,
) -> User:
    """Update mutable profile attributes for the authenticated user atomically."""
    user.full_name = payload.full_name
    if "phone" in payload.model_fields_set:
        user.phone = payload.phone
    try:
        db.commit()
        db.refresh(user)
    except Exception:
        db.rollback()
        raise
    return user
