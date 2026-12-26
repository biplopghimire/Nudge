"""Settings, read from environment variables or nudge-api/.env (see .env.example).

Each outside dependency has a switch. "mock" is the default for all of them,
so the API runs with no accounts or keys.
"""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="NUDGE_", extra="ignore")

    # Which implementation to use for each dependency.
    repository: Literal["memory", "postgres"] = "memory"
    ai: Literal["mock", "gemini"] = "mock"
    storage: Literal["mock", "local", "gcs"] = "mock"
    auth: Literal["mock", "jwt"] = "mock"
    canvas: Literal["mock", "live"] = "mock"

    email: Literal["mock", "resend"] = "mock"

    # Postgres (Supabase). Read as NUDGE_DATABASE_URL.
    database_url: str | None = None
    # Login tokens (NUDGE_AUTH=jwt). Make one with: python -c "import secrets; print(secrets.token_urlsafe(48))"
    jwt_secret: str | None = None
    token_days: int = 30
    # Password for the example accounts loaded by scripts/db.py when NUDGE_AUTH=jwt.
    seed_password: str | None = None

    # Sign-up codes (NUDGE_EMAIL=resend). email_from is an address on the domain verified in
    # Resend, like "Nudge <codes@example.com>". "mock" prints emails to the console instead.
    resend_api_key: str | None = None
    email_from: str | None = None

    # Gemini. Models are tried in order when one is overloaded or unavailable.
    # Student replies use Gemini 4 Hydrogen: on Nudge's own tutoring cases it coached better
    # than 3.x Flash. Gemini 4 has no "Stable" label yet, so the stable 3.8 Flash comes next.
    # Reading files stays on Flash-Lite: same text, about 3x faster and 8x cheaper.
    # The quick jobs behind the scenes (the second check on strict replies, file summaries,
    # chat titles, trending topics) run on Flash-Lite too: short answers that don't need
    # Hydrogen's coaching.
    gemini_api_key: str | None = None
    gemini_chat_models: list[str] = ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"]
    gemini_transcribe_models: list[str] = ["gemini-3.5-flash-lite", "gemini-3.8-flash"]
    gemini_quick_models: list[str] = ["gemini-3.5-flash-lite", "gemini-3.8-flash"]
    gemini_embedding_model: str = "gemini-embedding-2"
    gemini_timeout_seconds: float = 45.0

    # File storage. "local" keeps files in local_storage_dir; "gcs" uses the bucket,
    # signing links as gcs_signer (the backend's service account).
    bucket: str = "nudge-course-files"
    gcs_signer: str | None = "nudge-backend@nudge-513020.iam.gserviceaccount.com"
    local_storage_dir: str = ".storage"

    # Canvas. "live" talks to each teacher's own Canvas with the token they connect;
    # "mock" uses an example course. Tokens are encrypted with canvas_secret
    # (falls back to jwt_secret). cron_secret protects POST /canvas/sync-due.
    canvas_secret: str | None = None
    canvas_max_files: int = 100
    canvas_sync_minutes: int = 30
    cron_secret: str | None = None

    # App behavior.
    current_semester: str = "Fall 2026"
    timezone: str = "America/New_York"
    signed_url_minutes: int = 15
    cors_origins: list[str] = ["*"]

    # Mock only: how long an upload stays "processing".
    mock_processing_seconds: float = 5.0


@lru_cache
def get_settings() -> Settings:
    return Settings()
