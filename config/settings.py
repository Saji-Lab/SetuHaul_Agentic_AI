
import os
from dataclasses import dataclass


@dataclass(frozen=True)
class OpenRouterSettings:
    api_key: str
    base_url: str
    primary_model: str
    fallback_model: str

    @classmethod
    def from_environment(cls) -> "OpenRouterSettings":
        api_key = os.getenv("OPENROUTER_API_KEY", "").strip()

        base_url = os.getenv(
            "OPENROUTER_BASE_URL",
            "https://openrouter.ai/api/v1",
        ).strip()

        primary_model = os.getenv(
            "OPENROUTER_PRIMARY_MODEL", ""
        ).strip()

        fallback_model = os.getenv(
            "OPENROUTER_FALLBACK_MODEL", ""
        ).strip()

        missing = []

        if not api_key:
            missing.append("OPENROUTER_API_KEY")

        if not primary_model:
            missing.append("OPENROUTER_PRIMARY_MODEL")

        if not fallback_model:
            missing.append("OPENROUTER_FALLBACK_MODEL")

        if missing:
            raise ValueError(
                "Missing OpenRouter configuration: "
                + ", ".join(missing)
            )

        if not base_url.startswith("https://"):
            raise ValueError(
                "OpenRouter base URL must use HTTPS."
            )

        return cls(
            api_key=api_key,
            base_url=base_url,
            primary_model=primary_model,
            fallback_model=fallback_model,
        )
