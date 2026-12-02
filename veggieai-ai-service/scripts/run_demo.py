import json
import os
from pathlib import Path
import httpx

BASE_URL = os.getenv("MODERATION_BASE_URL", "http://localhost:8001")
API_KEY = os.getenv("MODERATION_API_KEY", "")
SAMPLES = Path(__file__).resolve().parents[1] / "samples" / "demo_posts.json"

with SAMPLES.open(encoding="utf-8") as file:
    examples = json.load(file)

for example in examples:
    expected = example.pop("expectedRiskLevel", None)
    demo_id = example.pop("demoId", "DEMO")
    response = httpx.post(
        f"{BASE_URL}/moderation/score",
        headers={"X-API-Key": API_KEY},
        json=example,
        timeout=12,
    )
    response.raise_for_status()
    result = response.json()
    print(f"{demo_id}: expected={expected}, actual={result['riskLevel']}, score={result['score']}, categories={result['categories']}")
    print(f"  {result['summary']}")
