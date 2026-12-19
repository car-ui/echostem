"""Application configuration loaded from environment variables."""
from __future__ import annotations

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = Path(__file__).resolve().parent / "data"
NCERT_PACKS_DIR = DATA_DIR / "ncert_packs"
PACK_OVERLAYS_DIR = DATA_DIR / "overlays"
AUDIO_CACHE_DIR = DATA_DIR / "audio_cache"
BENCHMARKS_DIR = DATA_DIR / "benchmarks"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    llm_provider: str = "auto"  # auto | gemini | openai | openrouter | demo
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"

    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"

    openrouter_api_key: str = ""
    openrouter_model: str = "google/gemini-2.5-flash"

    backend_host: str = "127.0.0.1"
    backend_port: int = 8000
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    confidence_review_threshold: float = 0.80
    plot_residual_abs_tol: float = 0.25
    plot_residual_rel_tol: float = 0.05
    max_upload_mb: int = 15
    daily_llm_call_cap: int = 200
    rate_limit_compile_per_min: int = 10
    rate_limit_tutor_per_min: int = 30
    rate_limit_tts_per_min: int = 60
    app_env: str = "development"  # development | production
    admin_token: str = ""

    def resolved_provider(self) -> str:
        choice = self.llm_provider.strip().lower()
        if choice == "demo":
            return "demo"
        if choice == "gemini" and self.gemini_api_key:
            return "gemini"
        if choice == "openai" and self.openai_api_key:
            return "openai"
        if choice == "openrouter" and self.openrouter_api_key:
            return "openrouter"
        # auto resolution
        if self.gemini_api_key:
            return "gemini"
        if self.openai_api_key:
            return "openai"
        if self.openrouter_api_key:
            return "openrouter"
        return "demo"

    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()

# Ensure runtime directories exist
for _dir in (NCERT_PACKS_DIR, PACK_OVERLAYS_DIR, AUDIO_CACHE_DIR, BENCHMARKS_DIR):
    _dir.mkdir(parents=True, exist_ok=True)
