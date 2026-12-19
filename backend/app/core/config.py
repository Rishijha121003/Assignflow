from typing import Optional
from pathlib import Path
from urllib.parse import urlsplit
from pydantic import model_validator, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Base directory of the project
BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent
ENV_PATH = BASE_DIR / ".env"


class Settings(BaseSettings):
    PROJECT_NAME: str = "AssignFlow"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    DATABASE_URL: str = ""
    ALLOWED_ORIGINS: str = "*"
    CANONICAL_URL: Optional[str] = None

    # Authentication configuration
    SECRET_KEY: str = "assignflow-super-secret-jwt-key-2026-production-ready"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 hours
    COOKIE_NAME: str = "access_token"
    COOKIE_SECURE: Optional[bool] = None
    ALLOW_TEACHER_SELF_REGISTRATION: Optional[bool] = None
    REQUIRE_VERIFIED_STUDENT_REGISTRATION: Optional[bool] = None
    BCRYPT_ROUNDS: int = 12
    PASSWORD_RESET_TOKEN_EXPIRE_MINUTES: int = 30
    INVITATION_TOKEN_EXPIRE_HOURS: int = 72
    LOGIN_MAX_ATTEMPTS_PER_EMAIL: int = 5
    LOGIN_MAX_ATTEMPTS_PER_IP: int = 20
    LOGIN_WINDOW_MINUTES: int = 15
    MFA_ENCRYPTION_KEY: Optional[str] = None
    MFA_CHALLENGE_EXPIRE_MINUTES: int = 5
    FRONTEND_BASE_URL: str = "http://localhost:5173"

    # Persistent Storage configuration
    STORAGE_DIR: Optional[Path] = None
    UPLOAD_DIR: Path = BASE_DIR / "backend" / "app" / "uploads" / "assignments"
    SUBMISSIONS_UPLOAD_DIR: Path = BASE_DIR / "backend" / "app" / "uploads" / "submissions"
    STAGING_UPLOAD_DIR: Path = BASE_DIR / "backend" / "app" / "uploads" / "staging"
    RESOURCES_UPLOAD_DIR: Path = BASE_DIR / "backend" / "app" / "uploads" / "resources"
    MAX_UPLOAD_SIZE_MB: int = 10

    # S3 / Object Storage configuration
    STORAGE_BACKEND: str = "local"  # "local" or "s3"
    S3_ENDPOINT_URL: Optional[str] = None
    S3_ACCESS_KEY_ID: Optional[str] = None
    S3_SECRET_ACCESS_KEY: Optional[str] = None
    S3_REGION: Optional[str] = None
    S3_BUCKET: Optional[str] = None
    S3_STAGING_PREFIX: str = "staging/"
    S3_SUBMISSIONS_PREFIX: str = "submissions/"
    S3_ASSIGNMENTS_PREFIX: str = "assignments/"
    S3_RESOURCES_PREFIX: str = "resources/"

    # Email / SMTP configuration (configurable provider with safe fallback)
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_TLS: bool = True
    EMAILS_FROM_EMAIL: str = "noreply@assignflow.edu"
    EMAILS_FROM_NAME: str = "AssignFlow Notifications"

    @property
    def max_upload_size_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def teacher_self_registration_enabled(self) -> bool:
        # Public teacher self-registration is permanently disabled.
        return False

    @property
    def cookie_secure_effective(self) -> bool:
        if self.COOKIE_SECURE is not None:
            return bool(self.COOKIE_SECURE)
        return not self.DEBUG and self.ENVIRONMENT.lower() != "development"

    @property
    def frontend_base_url_effective(self) -> str:
        if self.CANONICAL_URL and self.CANONICAL_URL.strip():
            return self.CANONICAL_URL.strip().rstrip("/")
        return self.FRONTEND_BASE_URL.strip().rstrip("/")

    @property
    def smtp_configured(self) -> bool:
        return bool(self.SMTP_HOST and self.SMTP_HOST.strip())

    model_config = SettingsConfigDict(
        env_file=(str(ENV_PATH), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("STORAGE_BACKEND")
    @classmethod
    def validate_storage_backend(cls, v: str) -> str:
        if v not in ("local", "s3"):
            raise ValueError("STORAGE_BACKEND must be 'local' or 's3'")
        return v

    @model_validator(mode="after")
    def validate_production_settings(self) -> "Settings":
        # Resolve persistent storage directory if configured
        if self.STORAGE_DIR:
            storage_path = Path(self.STORAGE_DIR).resolve()
            default_asgn = BASE_DIR / "backend" / "app" / "uploads" / "assignments"
            default_sub = BASE_DIR / "backend" / "app" / "uploads" / "submissions"
            default_staging = BASE_DIR / "backend" / "app" / "uploads" / "staging"
            default_resources = BASE_DIR / "backend" / "app" / "uploads" / "resources"
            if self.UPLOAD_DIR == default_asgn:
                self.UPLOAD_DIR = storage_path / "assignments"
            if self.SUBMISSIONS_UPLOAD_DIR == default_sub:
                self.SUBMISSIONS_UPLOAD_DIR = storage_path / "submissions"
            if self.STAGING_UPLOAD_DIR == default_staging:
                self.STAGING_UPLOAD_DIR = storage_path / "staging"
            if self.RESOURCES_UPLOAD_DIR == default_resources:
                self.RESOURCES_UPLOAD_DIR = storage_path / "resources"

        self.UPLOAD_DIR = Path(self.UPLOAD_DIR).resolve()
        self.SUBMISSIONS_UPLOAD_DIR = Path(self.SUBMISSIONS_UPLOAD_DIR).resolve()
        self.STAGING_UPLOAD_DIR = Path(self.STAGING_UPLOAD_DIR).resolve()
        self.RESOURCES_UPLOAD_DIR = Path(self.RESOURCES_UPLOAD_DIR).resolve()

        if not self.DATABASE_URL or not self.DATABASE_URL.strip():
            raise ValueError(
                "DATABASE_URL is not configured. Set DATABASE_URL in .env or environment variables (see .env.example)."
            )

        env = self.ENVIRONMENT.lower()
        if env in ("production", "staging"):
            if self.SECRET_KEY == "assignflow-super-secret-jwt-key-2026-production-ready":
                raise ValueError(f"Insecure SECRET_KEY: A custom secret key must be set in {env}.")
            if self.DEBUG:
                raise ValueError(f"Insecure DEBUG mode: DEBUG must be set to False in {env}.")
            if self.ALLOWED_ORIGINS == "*" or not self.ALLOWED_ORIGINS.strip():
                raise ValueError(f"Insecure ALLOWED_ORIGINS: Wildcard origins ('*') are prohibited in {env}.")
            if not (self.MFA_ENCRYPTION_KEY and self.MFA_ENCRYPTION_KEY.strip()):
                raise ValueError(f"Missing MFA_ENCRYPTION_KEY: A dedicated key must be set in {env}.")
            fe_host = (urlsplit(self.frontend_base_url_effective).hostname or "").lower()
            if not fe_host or fe_host in ("localhost", "127.0.0.1", "::1"):
                raise ValueError(
                    f"Insecure FRONTEND_BASE_URL/CANONICAL_URL: Non-localhost URL must be set in {env}."
                )

            # Validate S3 settings if using S3 backend in production
            if self.STORAGE_BACKEND == "s3":
                if not self.S3_ENDPOINT_URL or not self.S3_ENDPOINT_URL.strip():
                    raise ValueError("S3_ENDPOINT_URL must be set when STORAGE_BACKEND=s3")
                if not self.S3_ACCESS_KEY_ID or not self.S3_ACCESS_KEY_ID.strip():
                    raise ValueError("S3_ACCESS_KEY_ID must be set when STORAGE_BACKEND=s3")
                if not self.S3_SECRET_ACCESS_KEY or not self.S3_SECRET_ACCESS_KEY.strip():
                    raise ValueError("S3_SECRET_ACCESS_KEY must be set when STORAGE_BACKEND=s3")
                if not self.S3_REGION or not self.S3_REGION.strip():
                    raise ValueError("S3_REGION must be set when STORAGE_BACKEND=s3")
                if not self.S3_BUCKET or not self.S3_BUCKET.strip():
                    raise ValueError("S3_BUCKET must be set when STORAGE_BACKEND=s3")
        return self


settings = Settings()

# Ensure uploads directories exist on startup
settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
settings.SUBMISSIONS_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
settings.STAGING_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
settings.RESOURCES_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
