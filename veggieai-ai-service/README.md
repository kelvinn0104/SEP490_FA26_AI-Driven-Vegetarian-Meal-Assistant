# VeggieAI AI Moderation Service

FastAPI service for content risk scoring. It only returns a recommendation; it never publishes or removes posts.

## Run locally

```bash
cd veggieai-ai-service
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Set GOOGLE_API_KEY and MODERATION_API_KEY in .env
uvicorn app.main:app --reload --port 8001
```

Health: `GET http://localhost:8001/health`
Score: `POST http://localhost:8001/moderation/score`, header `X-API-Key: <MODERATION_API_KEY>`.

Thresholds are environment-configurable: safe <= 20, warning <= 59, danger >= 60 by default.

## Example request

```json
{
  "postType": "blog",
  "title": "Cách làm bún chay",
  "content": "Dùng đậu hũ, nấm, rau thơm và nước tương.",
  "videoSummary": null,
  "recipeIngredients": [
    {"name": "Đậu hũ", "quantity": "200 g"},
    {"name": "Nấm đùi gà", "quantity": "100 g"}
  ]
}
```

The service validates the response against Pydantic and Gemini's JSON response schema. It removes any highlight quote that is not an exact substring of the submitted content/ingredients.

## Run the six demo cases

After the service is running and `MODERATION_API_KEY` is set in the shell:

```bash
python scripts/run_demo.py
```

The script prints expected vs actual risk for two safe, two warning, and two danger examples. LLM results can vary; the expected labels are evaluation targets, not hard-coded outputs.
