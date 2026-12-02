from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    google_api_key: str = ""
    gemini_model: str = "gemini-3.8-flash"
    moderation_api_key: str = ""
    moderation_timeout_seconds: float = 8.0
    moderation_safe_max_score: int = 20
    moderation_warning_max_score: int = 59
    moderation_danger_min_score: int = 60
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
