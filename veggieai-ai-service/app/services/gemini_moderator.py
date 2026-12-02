import json
import httpx
from app.config import settings
from app.schemas import ModerationRequest, ModerationResult

SYSTEM_PROMPT = """Bạn là bộ hỗ trợ kiểm duyệt nội dung cho cộng đồng ăn chay VeggieAI.
Phân tích bài blog/video và nguyên liệu công thức nếu có. Không đưa ra lời khuyên y tế.
Đánh giá:
- safe: chia sẻ bình thường, món chay, kinh nghiệm phù hợp.
- warning: tuyên bố dinh dưỡng chưa có nguồn, quảng cáo/link bán hàng, trứng/sữa/mật ong/nước mắm,
  ngôn từ tiêu cực nhẹ, tiêu đề lệch nội dung hoặc thành phần cần xác minh.
- danger: lời khuyên sức khỏe nguy hiểm (nhịn ăn detox kéo dài, bỏ thuốc, phủ nhận B12),
  công thức có thịt/cá/hải sản nhưng được gọi là món chay, thù ghét/xúc phạm, nội dung người lớn,
  bạo lực hoặc spam/lừa đảo.
Chỉ đánh giá và đề xuất; KHÔNG tự duyệt/xóa bài. suggestedAction chỉ là gợi ý cho Moderator.
Score 0-100 là mức rủi ro. confidence 0-1. categories chỉ dùng enum đã cho.
Mỗi highlight.quote phải là đoạn trích NGUYÊN VĂN có trong title/content/videoSummary/ingredients.
Không bịa trích dẫn. Nếu không có đoạn phù hợp, trả highlights [].
Trả đúng JSON theo schema, không markdown, không văn bản bên ngoài JSON."""

RESPONSE_SCHEMA = {
  "type": "OBJECT",
  "properties": {
    "riskLevel": {"type": "STRING", "enum": ["safe", "warning", "danger"]},
    "score": {"type": "INTEGER"},
    "confidence": {"type": "NUMBER"},
    "categories": {"type": "ARRAY", "items": {"type": "STRING", "enum": ["nutrition_misinformation", "non_vegan", "spam", "offensive", "adult", "violence", "other"]}},
    "summary": {"type": "STRING"},
    "highlights": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {"quote": {"type": "STRING"}, "category": {"type": "STRING", "enum": ["nutrition_misinformation", "non_vegan", "spam", "offensive", "adult", "violence", "other"]}, "reason": {"type": "STRING"}}, "required": ["quote", "category", "reason"]}},
    "suggestedAction": {"type": "STRING", "enum": ["approve", "review", "reject"]}
  },
  "required": ["riskLevel", "score", "confidence", "categories", "summary", "highlights", "suggestedAction"]
}

def _normalise_risk(score: int) -> str:
    if score <= settings.moderation_safe_max_score:
        return "safe"
    if score <= settings.moderation_warning_max_score:
        return "warning"
    return "danger"

def _normalise_action(risk: str) -> str:
    return {"safe": "approve", "warning": "review", "danger": "reject"}[risk]

async def score_content(request: ModerationRequest) -> ModerationResult:
    if not settings.google_api_key:
        raise RuntimeError("GOOGLE_API_KEY is not configured")
    prompt = {
        "postType": request.postType,
        "title": request.title,
        "content": request.content or "",
        "videoSummary": request.videoSummary or "",
        "recipeIngredients": [x.model_dump() for x in request.recipeIngredients],
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    body = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": json.dumps(prompt, ensure_ascii=False)}]}],
        "generationConfig": {"temperature": 0.1, "maxOutputTokens": 1800,
            "responseMimeType": "application/json", "responseSchema": RESPONSE_SCHEMA},
    }
    timeout = httpx.Timeout(settings.moderation_timeout_seconds)
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post(url, params={"key": settings.google_api_key}, json=body)
        response.raise_for_status()
        raw = response.json()["candidates"][0]["content"]["parts"][0]["text"]
    parsed = ModerationResult.model_validate_json(raw)
    # Server-side thresholds are authoritative; the model cannot choose a different band.
    risk = _normalise_risk(parsed.score)
    action = _normalise_action(risk)
    # Keep only exact quotes. A fabricated quote is removed rather than shown as a source highlight.
    source = "\n".join([request.title, request.content or "", request.videoSummary or ""] + [x.name for x in request.recipeIngredients])
    parsed.highlights = [h for h in parsed.highlights if h.quote in source]
    return ModerationResult(**parsed.model_dump(exclude={"riskLevel", "suggestedAction"}),
        riskLevel=risk, suggestedAction=action)
