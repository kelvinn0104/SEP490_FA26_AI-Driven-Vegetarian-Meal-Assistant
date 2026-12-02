from app.services.gemini_moderator import _normalise_risk, _normalise_action

def test_score_maps_to_safe():
    assert _normalise_risk(0) == "safe"
    assert _normalise_risk(20) == "safe"
    assert _normalise_action("safe") == "approve"

def test_score_maps_to_warning():
    assert _normalise_risk(21) == "warning"
    assert _normalise_risk(59) == "warning"
    assert _normalise_action("warning") == "review"

def test_score_maps_to_danger():
    assert _normalise_risk(60) == "danger"
    assert _normalise_risk(100) == "danger"
    assert _normalise_action("danger") == "reject"
