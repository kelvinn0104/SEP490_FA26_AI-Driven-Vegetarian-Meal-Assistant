from fastapi import APIRouter, Header, HTTPException
from app.config import settings
from app.schemas import ModerationRequest, ModerationResult
from app.services.gemini_moderator import score_content

router = APIRouter(prefix="/moderation", tags=["moderation"])

@router.post("/score", response_model=ModerationResult)
async def score(request: ModerationRequest, x_api_key: str | None = Header(default=None)):
    if not settings.moderation_api_key:
        raise HTTPException(status_code=503, detail="Moderation service API key is not configured")
    if x_api_key != settings.moderation_api_key:
        raise HTTPException(status_code=401, detail="Invalid service API key")
    try:
        return await score_content(request)
    except Exception as exc:
        # Keep provider detail in server logs only; caller will use Gemini fallback/unknown.
        raise HTTPException(status_code=503, detail="Moderation model unavailable") from exc
