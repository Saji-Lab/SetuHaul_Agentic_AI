from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.outputs import ChatGeneration, ChatResult

from openai import (
    APIConnectionError,
    APITimeoutError,
    InternalServerError,
    RateLimitError,
)

FALLBACK_EXCEPTIONS = (
    APIConnectionError,
    APITimeoutError,
    RateLimitError,
    InternalServerError,
)


class FallbackChatModel(BaseChatModel):
    """BaseChatModel-compatible primary/fallback model router."""

    primary: BaseChatModel
    fallback: BaseChatModel

    model_config = {"arbitrary_types_allowed": True}

    @property
    def _llm_type(self) -> str:
        return "openrouter_primary_fallback"

    def _generate(
        self,
        messages,
        stop=None,
        run_manager=None,
        **kwargs,
    ) -> ChatResult:
        router = self.primary.with_fallbacks(
            [self.fallback],
            exceptions_to_handle=FALLBACK_EXCEPTIONS,
        )

        response = router.invoke(
            messages,
            stop=stop,
            **kwargs,
        )

        return ChatResult(
            generations=[ChatGeneration(message=response)]
        )

    async def _agenerate(
        self,
        messages,
        stop=None,
        run_manager=None,
        **kwargs,
    ) -> ChatResult:
        router = self.primary.with_fallbacks(
            [self.fallback],
            exceptions_to_handle=FALLBACK_EXCEPTIONS,
        )

        response = await router.ainvoke(
            messages,
            stop=stop,
            **kwargs,
        )

        return ChatResult(
            generations=[ChatGeneration(message=response)]
        )

    def bind_tools(self, tools, **kwargs):
        primary_bound = self.primary.bind_tools(tools, **kwargs)
        fallback_bound = self.fallback.bind_tools(tools, **kwargs)

        return primary_bound.with_fallbacks(
            [fallback_bound],
            exceptions_to_handle=FALLBACK_EXCEPTIONS,
        )
