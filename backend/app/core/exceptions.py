from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse


class AppError(Exception):
    """Base domain exception mapped to structured JSON HTTP error responses."""

    status_code: int = status.HTTP_400_BAD_REQUEST
    code: str = "BAD_REQUEST"

    def __init__(
        self,
        detail: str,
        *,
        code: str | None = None,
        status_code: int | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(detail)
        self.detail = detail
        if code is not None:
            self.code = code
        if status_code is not None:
            self.status_code = status_code
        self.headers = headers


class BadRequestError(AppError):
    """400 Bad Request domain error."""

    status_code = status.HTTP_400_BAD_REQUEST
    code = "BAD_REQUEST"


class UnauthorizedError(AppError):
    """401 Unauthorized domain error."""

    status_code = status.HTTP_401_UNAUTHORIZED
    code = "UNAUTHORIZED"

    def __init__(
        self,
        detail: str = "Authentication required",
        *,
        code: str | None = None,
    ) -> None:
        super().__init__(
            detail,
            code=code or self.code,
            headers={"WWW-Authenticate": "Bearer"},
        )


class ForbiddenError(AppError):
    """403 Forbidden domain error."""

    status_code = status.HTTP_403_FORBIDDEN
    code = "FORBIDDEN"


class NotFoundError(AppError):
    """404 Not Found domain error."""

    status_code = status.HTTP_404_NOT_FOUND
    code = "NOT_FOUND"


class ConflictError(AppError):
    """409 Conflict domain error."""

    status_code = status.HTTP_409_CONFLICT
    code = "CONFLICT"


def register_exception_handlers(app: FastAPI) -> None:
    """Register global exception handlers for domain AppError subclasses."""

    @app.exception_handler(AppError)
    def _handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail, "code": exc.code},
            headers=exc.headers,
        )
