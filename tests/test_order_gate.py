import time
import pytest


def test_no_order_without_earlier_preview_and_yes(monkeypatch):
    from backend import agent  # late import so test_twiggy can set its test DB first

    user = {"id": 1}
    monkeypatch.setattr(agent, "_pending_confirmation", lambda u, t: None)
    assert agent._gate_order(user, "place_order", {}, "yes", time.time())
    assert agent._gate_order(user, "place_order", {}, "ok", time.time())
    assert agent._gate_order(user, "place_order", {}, "ok place it", time.time())
    monkeypatch.setattr(agent, "_pending_confirmation", lambda u, t: "CNF-OLD")
    assert agent._gate_order(user, "place_order", {}, "order something spicy", time.time())
    assert agent._gate_order(user, "place_order", {}, "no, don't place it", time.time())
    args = {"confirmation_id": "made-up"}
    assert agent._gate_order(user, "place_order", args, "yes", time.time()) is None
    assert args["confirmation_id"] == "CNF-OLD"


@pytest.mark.parametrize(
    "msg",
    [
        "yes",
        "yes please",
        "ok",
        "OK",
        "ok!",
        "okay",
        "sure",
        "ha",
        "han",
        "haa",
        "haan",
        "aama",
        "ok place it",
        "ok please",
        "okay please",
        "sure please",
        "ha please",
        "han please",
        "haa please",
        "haan please",
        "aama please",
        "ok place it please",
        "please ok",
        "please ok place it",
        "ok please place it",
    ],
)
def test_gate_accepts_whole_confirmation_variants_with_prior_preview(monkeypatch, msg):
    from backend import agent

    user = {"id": 1}
    monkeypatch.setattr(agent, "_pending_confirmation", lambda u, t: "CNF-PREV")
    args = {}
    assert agent._gate_order(user, "place_order", args, msg, time.time()) is None
    assert args["confirmation_id"] == "CNF-PREV"


@pytest.mark.parametrize(
    "msg",
    [
        "",
        "ok show me the menu",
        "okay show me desserts",
        "sure let me check the menu",
        "not ok",
        "not okay",
        "not sure",
        "no ok",
        "ok?",
        "okay?",
        "sure?",
        "yes?",
        "haan?",
        "aama?",
        "ok place it?",
        "can you place it",
        "should i place the order",
        "what is in my cart",
        "ok what is the ETA",
        "wait",
    ],
)
def test_gate_rejects_non_confirmations_and_questions(monkeypatch, msg):
    from backend import agent

    user = {"id": 1}
    monkeypatch.setattr(agent, "_pending_confirmation", lambda u, t: "CNF-PREV")
    res = agent._gate_order(user, "place_order", {}, msg, time.time())
    assert res is not None
    assert res["ok"] is False
    assert res["error_code"] == "USER_CONFIRMATION_REQUIRED"
