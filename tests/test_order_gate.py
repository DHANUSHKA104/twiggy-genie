import time


def test_no_order_without_earlier_preview_and_yes(monkeypatch):
    from backend import agent  # late import so test_twiggy can set its test DB first

    user = {"id": 1}
    monkeypatch.setattr(agent, "_pending_confirmation", lambda u, t: None)
    assert agent._gate_order(user, "place_order", {}, "yes", time.time())
    monkeypatch.setattr(agent, "_pending_confirmation", lambda u, t: "CNF-OLD")
    assert agent._gate_order(user, "place_order", {}, "order something spicy", time.time())
    assert agent._gate_order(user, "place_order", {}, "no, don't place it", time.time())
    args = {"confirmation_id": "made-up"}
    assert agent._gate_order(user, "place_order", args, "yes", time.time()) is None
    assert args["confirmation_id"] == "CNF-OLD"
