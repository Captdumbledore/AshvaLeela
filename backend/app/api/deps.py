import uuid
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.models.enums import UserRole
from app.models.user import User
from app.repositories import user_repo

bearer_scheme = HTTPBearer(auto_error=False)

DbSession = Annotated[Session, Depends(get_db)]
BearerCredentials = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)]


def get_current_user(
    credentials: BearerCredentials,
    db: DbSession,
) -> User:
    """Validate Bearer JWT and return the active database User (read-only query)."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Authentication required", code="NOT_AUTHENTICATED")

    payload = decode_access_token(credentials.credentials)
    subject = payload.get("sub")
    try:
        user_id = uuid.UUID(str(subject))
    except (ValueError, TypeError) as exc:
        raise UnauthorizedError("Invalid authentication subject", code="INVALID_TOKEN") from exc

    user = user_repo.get_by_id(db, user_id)
    if user is None:
        raise UnauthorizedError("Authenticated user no longer exists", code="UNAUTHORIZED")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_admin(current_user: CurrentUser) -> User:
    """Ensure the authenticated database user holds the ADMIN role."""
    if current_user.role != UserRole.ADMIN:
        raise ForbiddenError("Administrator access required", code="FORBIDDEN")
    return current_user


CurrentAdmin = Annotated[User, Depends(require_admin)]
