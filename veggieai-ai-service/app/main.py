from fastapi import FastAPI
from app.routers.moderation import router as moderation_router

app = FastAPI(title="VeggieAI Moderation Service", version="1.0.0")
app.include_router(moderation_router)

@app.get("/health")
async def health():
    return {"status": "ok", "service": "veggieai-ai-moderation"}
