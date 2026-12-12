from os import PathLike

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.router import api_router
from app.core.config import get_settings
from app.core.database import check_database_connection
from app.core.exceptions import register_exception_handlers
from app.services import upload_service

settings = get_settings()
upload_service.get_event_uploads_dir()


class _UploadsStaticFiles(StaticFiles):
    """StaticFiles mount reading the active upload directory dynamically."""

    @property
    def all_directories(self) -> list[str | PathLike[str]]:
        return [str(upload_service.get_uploads_root())]

    @all_directories.setter
    def all_directories(self, _value: list[str | PathLike[str]]) -> None:
        pass


app = FastAPI(title=settings.APP_NAME, debug=settings.DEBUG)
register_exception_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api")
app.mount(
    "/uploads",
    _UploadsStaticFiles(directory=str(upload_service.get_uploads_root()), check_dir=False),
    name="uploads",
)


@app.get("/api/health", tags=["health"])
def health_check() -> dict[str, str]:
    """Basic liveness and database connectivity probe."""
    db_ok = check_database_connection()
    return {"status": "ok", "database": "connected" if db_ok else "unreachable"}
