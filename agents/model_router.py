from langchain_openai import ChatOpenAI

from config.settings import OpenRouterSettings
from agents.fallback_chat_model import FallbackChatModel


def create_model_router() -> FallbackChatModel:
    """Create a LangChain-compatible OpenRouter primary/fallback model."""

    settings = OpenRouterSettings.from_environment()

    model_options = {
        "api_key": settings.api_key,
        "base_url": settings.base_url,
        "temperature": 0,
        "timeout": 30,
        "max_retries": 0,
    }

    primary = ChatOpenAI(
        model=settings.primary_model,
        **model_options,
    )

    fallback = ChatOpenAI(
        model=settings.fallback_model,
        **model_options,
    )

    return FallbackChatModel(
        primary=primary,
        fallback=fallback,
    )
