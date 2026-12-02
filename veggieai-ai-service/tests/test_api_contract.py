from fastapi.testclient import TestClient
from app.main import app
from app.routers import moderation

client = TestClient(app)

def test_health():
    response = client.get('/health')
    assert response.status_code == 200
    assert response.json()['status'] == 'ok'

def test_missing_internal_key_fails_closed(monkeypatch):
    monkeypatch.setattr(moderation.settings, 'moderation_api_key', '')
    response = client.post('/moderation/score', json={'postType': 'blog', 'title': 'Test'}, headers={'X-API-Key': 'anything'})
    assert response.status_code == 503

def test_moderation_contract_has_only_required_response_fields():
    from app.schemas import ModerationResult
    assert set(ModerationResult.model_fields) == {
        'riskLevel', 'score', 'confidence', 'categories', 'summary', 'highlights', 'suggestedAction'
    }
