from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import get_settings
from app.core.database import check_database_connection
from app.core.exceptions import register_exception_handlers

settings = get_settings()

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


@app.get("/api/health", tags=["health"])
def health_check() -> dict[str, str]:
    """Basic liveness and database connectivity probe."""
    db_ok = check_database_connection()
    return {"status": "ok", "database": "connected" if db_ok else "unreachable"}
