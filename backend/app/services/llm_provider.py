"""Pluggable Multimodal & Text LLM Provider (Gemini 2.5 Flash, OpenAI, OpenRouter, Demo)."""
from __future__ import annotations

import asyncio
import base64
import json
import re
from typing import Any, Optional

from app.config import settings
from app.security import check_daily_llm_cap


def _extract_json_block(text: str) -> dict[str, Any]:
    """Robustly parse JSON from an LLM response, stripping markdown code fences if present."""
    cleaned = text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1)
    else:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            cleaned = cleaned[start : end + 1]
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Malformed JSON from AI provider: {exc}") from exc
    if not isinstance(parsed, dict):
        raise ValueError("AI provider returned JSON that is not an object.")
    return parsed


class LLMProvider:
    """Unified interface across Gemini, OpenAI, OpenRouter, and deterministic Demo fallback."""

    def __init__(self) -> None:
        self.provider = settings.resolved_provider()

    def active_provider_name(self) -> str:
        self.provider = settings.resolved_provider()
        return self.provider

    async def generate_json_from_image(
        self,
        prompt: str,
        image_bytes: bytes,
        mime_type: str = "image/png",
    ) -> tuple[dict[str, Any], str]:
        provider = self.active_provider_name()

        if provider == "gemini":
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.gemini_api_key)
            candidates = [settings.gemini_model, "gemini-3.5-flash-lite", "gemini-2.5-flash"]
            last_err: Exception | None = None
            for model_name in dict.fromkeys(candidates):
                try:
                    check_daily_llm_cap()
                    resp = await asyncio.wait_for(
                        client.aio.models.generate_content(
                            model=model_name,
                            contents=[
                                types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                                prompt,
                            ],
                            config=types.GenerateContentConfig(
                                response_mime_type="application/json",
                                temperature=0.1,
                            ),
                        ),
                        timeout=45.0,
                    )
                    return _extract_json_block(resp.text or "{}"), f"gemini:{model_name}"
                except asyncio.TimeoutError as exc:
                    last_err = TimeoutError("AI provider timed out after 45s. Please try again.")
                    raise last_err from exc
                except Exception as exc:
                    last_err = exc
                    msg = str(exc)
                    if any(code in msg for code in ("503", "UNAVAILABLE", "429", "404", "NOT_FOUND")):
                        continue
                    raise
            raise last_err or RuntimeError("Gemini image generation failed")

        if provider in ("openai", "openrouter"):
            from openai import AsyncOpenAI

            if provider == "openrouter":
                client = AsyncOpenAI(
                    api_key=settings.openrouter_api_key,
                    base_url="https://openrouter.ai/api/v1",
                    timeout=45.0,
                )
                model = settings.openrouter_model
            else:
                client = AsyncOpenAI(api_key=settings.openai_api_key, timeout=45.0)
                model = settings.openai_model

            b64 = base64.b64encode(image_bytes).decode("ascii")
            check_daily_llm_cap()
            check_daily_llm_cap()
            completion = await client.chat.completions.create(
                model=model,
                temperature=0.1,
                response_format={"type": "json_object"},
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": prompt},
                            {
                                "type": "image_url",
                                "image_url": {"url": f"data:{mime_type};base64,{b64}"},
                            },
                        ],
                    }
                ],
            )
            content = completion.choices[0].message.content or "{}"
            return _extract_json_block(content), f"{provider}:{model}"

        raise RuntimeError("No live LLM API key configured; using demo fallback.")

    async def generate_json_from_text(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> tuple[dict[str, Any], str]:
        provider = self.active_provider_name()

        if provider == "gemini":
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.gemini_api_key)
            candidates = [settings.gemini_model, "gemini-3.5-flash-lite", "gemini-2.5-flash"]
            last_err: Exception | None = None
            for model_name in dict.fromkeys(candidates):
                try:
                    check_daily_llm_cap()
                    resp = await asyncio.wait_for(
                        client.aio.models.generate_content(
                            model=model_name,
                            contents=user_prompt,
                            config=types.GenerateContentConfig(
                                system_instruction=system_prompt,
                                response_mime_type="application/json",
                                temperature=0.2,
                            ),
                        ),
                        timeout=45.0,
                    )
                    return _extract_json_block(resp.text or "{}"), f"gemini:{model_name}"
                except asyncio.TimeoutError as exc:
                    raise TimeoutError("AI provider timed out after 45s. Please try again.") from exc
                except Exception as exc:
                    last_err = exc
                    msg = str(exc)
                    if any(code in msg for code in ("503", "UNAVAILABLE", "429", "404", "NOT_FOUND")):
                        continue
                    raise
            raise last_err or RuntimeError("Gemini text generation failed")

        if provider in ("openai", "openrouter"):
            from openai import AsyncOpenAI

            if provider == "openrouter":
                client = AsyncOpenAI(
                    api_key=settings.openrouter_api_key,
                    base_url="https://openrouter.ai/api/v1",
                    timeout=45.0,
                )
                model = settings.openrouter_model
            else:
                client = AsyncOpenAI(api_key=settings.openai_api_key, timeout=45.0)
                model = settings.openai_model

            check_daily_llm_cap()
            completion = await client.chat.completions.create(
                model=model,
                temperature=0.2,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            )
            content = completion.choices[0].message.content or "{}"
            return _extract_json_block(content), f"{provider}:{model}"

        raise RuntimeError("No live LLM API key configured; using demo fallback.")


llm_provider = LLMProvider()
