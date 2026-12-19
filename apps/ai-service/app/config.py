"""EnterpriseX AI & Analytics Service configuration."""

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    app_env: str = os.getenv("APP_ENV", "development")
    core_api_url: str = os.getenv("CORE_API_URL", "http://localhost:4000")
    jwt_access_secret: str = os.getenv(
        "JWT_ACCESS_SECRET", "enterprisex-dev-access-secret-key-min-32-chars"
    )
    ai_internal_token: str = os.getenv(
        "AI_INTERNAL_TOKEN", "enterprisex-dev-internal-service-token-32"
    )
    llm_provider: str = os.getenv("LLM_PROVIDER", "mock")
    llm_model: str = os.getenv("LLM_MODEL", "mock-enterprisex-v1")
    llm_api_key: str = os.getenv("LLM_API_KEY", "")
    embedding_provider: str = os.getenv("EMBEDDING_PROVIDER", "mock")
    embedding_dimensions: int = int(os.getenv("EMBEDDING_DIMENSIONS", "384"))
    agent_max_steps: int = int(os.getenv("AGENT_MAX_STEPS", "8"))


settings = Settings()
