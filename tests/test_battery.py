"""Optional battery telemetry on the device heartbeat.

The contract is defensive and runtime-only: a valid report is
``{"percent": int 0..100, "charging": bool}`` from the one active owned
socket, it never reaches SQLite or the durable ETag, and it expires on its
own monotonic clock even while ordinary heartbeats continue. Malformed
reports are ignored without breaking presence, and a replacement/disconnect
forgets the old connection's reading.
"""

import asyncio
import json
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from starlette.websockets import WebSocketDisconnect

import main
from tabletwall import operator_state, persist, protocol

DEVICE_ID = "0f8fad5b-d9cb-469f-a165-70867728950e"


def register(client):
    response = client.post("/devices/register", json={
        "device_id": DEVICE_ID, "width": 1024, "height": 768,
        "device_type": "ipad",
    })
    assert response.status_code == 200, response.text


def device_url() -> str:
    return f"/ws/device?device_id={DEVICE_ID}"


def config(client) -> dict:
    return client.get("/api/v3/config").json()


def runtime_battery(client):
    return config(client)["runtime"]["devices"][DEVICE_ID]["battery"]


def receive_until(controller, predicate):
    for _ in range(20):
        frame = controller.receive_json()
        if predicate(frame):
            return frame
    raise AssertionError("expected frame was not received")


def heartbeat_updated(controller, battery):
    return receive_until(
        controller,
        lambda frame: frame["type"] == "device_updated"
        and frame["device"].get("battery") == battery,
    )


class Controller:
    def __init__(self, on_send=None):
        self.frames = []
        self.on_send = on_send

    async def send_json(self, frame):
        self.frames.append(frame)
        if self.on_send is not None:
            self.on_send(frame)


def test_heartbeat_battery_is_published_live_and_in_operator_snapshots(client):
    register(client)
    with client.websocket_connect("/ws/controller?protocol=3") as controller:
        first = controller.receive_json()
        assert first["type"] == "snapshot"
        assert first["config"]["runtime"]["devices"][DEVICE_ID]["battery"] is None
        assert first["devices"][0]["battery"] is None

        with client.websocket_connect(device_url()) as device:
            assert device.receive_json()["type"] == "welcome"
            online = receive_until(controller, lambda frame: frame["type"] == "device_online")
            assert online["device"]["battery"] is None

            device.send_json({"type": "heartbeat", "battery": {"percent": 87, "charging": True}})
            update = heartbeat_updated(controller, {"percent": 87, "charging": True})
            assert update["device"]["online"] is True
            assert runtime_battery(client) == {"percent": 87, "charging": True}
            assert operator_state.device_status(DEVICE_ID)["battery"] == {
                "percent": 87, "charging": True,
            }

            # A controller that connects after the report gets it in the
            # authoritative snapshot, both in the runtime projection and in
            # the legacy ``devices`` list.
            with client.websocket_connect("/ws/controller?protocol=3") as second:
                snapshot = second.receive_json()
                assert snapshot["type"] == "snapshot"
                assert snapshot["config"]["runtime"]["devices"][DEVICE_ID]["battery"] == {
                    "percent": 87, "charging": True,
                }
                assert snapshot["devices"][0]["battery"] == {"percent": 87, "charging": True}


@pytest.mark.parametrize("percent,charging", [(0, False), (100, True)])
def test_battery_accepts_contract_boundaries(client, percent, charging):
    register(client)
    with client.websocket_connect("/ws/controller?protocol=3") as controller:
        controller.receive_json()
        with client.websocket_connect(device_url()) as device:
            device.receive_json()
            receive_until(controller, lambda frame: frame["type"] == "device_online")
            device.send_json({"type": "heartbeat", "battery": {
                "percent": percent, "charging": charging,
            }})
            heartbeat_updated(controller, {"percent": percent, "charging": charging})
            assert runtime_battery(client) == {"percent": percent, "charging": charging}


def test_missing_battery_keeps_a_fresh_reading_and_never_breaks_the_heartbeat(client):
    register(client)
    with client.websocket_connect("/ws/controller?protocol=3") as controller:
        controller.receive_json()
        with client.websocket_connect(device_url()) as device:
            device.receive_json()
            receive_until(controller, lambda frame: frame["type"] == "device_online")
            before = main.devices[DEVICE_ID]["last_seen_mono"]
            device.send_json({"type": "heartbeat", "battery": {"percent": 55, "charging": False}})
            heartbeat_updated(controller, {"percent": 55, "charging": False})

            device.send_json({"type": "heartbeat"})
            assert client.get("/devices").json()[DEVICE_ID]["online"] is True
            assert main.devices[DEVICE_ID]["last_seen_mono"] > before
            assert runtime_battery(client) == {"percent": 55, "charging": False}


def test_repeated_identical_reports_do_not_rebroadcast(client, monkeypatch):
    broadcasts = []
    original = main._broadcast

    async def spy(frame):
        broadcasts.append(frame)
        await original(frame)

    monkeypatch.setattr(main, "_broadcast", spy)
    register(client)
    with client.websocket_connect("/ws/controller?protocol=3") as controller:
        controller.receive_json()
        with client.websocket_connect(device_url()) as device:
            device.receive_json()
            receive_until(controller, lambda frame: frame["type"] == "device_online")
            broadcasts.clear()
            device.send_json({"type": "heartbeat", "battery": {"percent": 50, "charging": False}})
            heartbeat_updated(controller, {"percent": 50, "charging": False})
            device.send_json({"type": "heartbeat", "battery": {"percent": 50, "charging": False}})
            device.send_json({"type": "heartbeat", "battery": {"percent": 49, "charging": False}})
            # The repeated reading produced no frame; the next one is the
            # actual change.
            heartbeat_updated(controller, {"percent": 49, "charging": False})
            updates = [frame["device"]["battery"] for frame in broadcasts
                       if frame["type"] == "device_updated"
                       and frame["device"].get("device_id") == DEVICE_ID]
            assert updates == [
                {"percent": 50, "charging": False},
                {"percent": 49, "charging": False},
            ]


@pytest.mark.parametrize("report", [
    None,
    {},
    {"percent": 50},
    {"charging": False},
    {"percent": 50.0, "charging": False},
    {"percent": True, "charging": False},
    {"percent": 50, "charging": 0},
    {"percent": 50, "charging": "false"},
    {"percent": -1, "charging": False},
    {"percent": 101, "charging": False},
    {"percent": 50, "charging": False, "extra": 1},
    {"percent": float("nan"), "charging": False},
    {"percent": float("inf"), "charging": False},
    [50, False],
    "battery",
])
def test_malformed_reports_are_ignored_without_a_broadcast(client, monkeypatch, report):
    broadcasts = []
    original = main._broadcast

    async def spy(frame):
        broadcasts.append(frame)
        await original(frame)

    monkeypatch.setattr(main, "_broadcast", spy)
    register(client)
    with client.websocket_connect("/ws/controller?protocol=3") as controller:
        controller.receive_json()
        with client.websocket_connect(device_url()) as device:
            device.receive_json()
            receive_until(controller, lambda frame: frame["type"] == "device_online")
            broadcasts.clear()

            device.send_json({"type": "heartbeat", "battery": report})
            device.send_json({"type": "heartbeat", "battery": {"percent": 71, "charging": True}})
            # If the malformed report had been accepted or broadcast, the
            # update list would contain anything but the valid reading.
            heartbeat_updated(controller, {"percent": 71, "charging": True})
            updates = [frame["device"]["battery"] for frame in broadcasts
                       if frame["type"] == "device_updated"
                       and frame["device"].get("device_id") == DEVICE_ID]
            assert updates == [{"percent": 71, "charging": True}]
            assert client.get("/devices").json()[DEVICE_ID]["online"] is True
            assert runtime_battery(client) == {"percent": 71, "charging": True}


def test_a_malformed_report_does_not_extend_a_reading_past_its_expiry(client):
    register(client)
    with client.websocket_connect("/ws/controller?protocol=3") as controller:
        controller.receive_json()
        with client.websocket_connect(device_url()) as device:
            device.receive_json()
            receive_until(controller, lambda frame: frame["type"] == "device_online")
            device.send_json({"type": "heartbeat", "battery": {"percent": 40, "charging": False}})
            heartbeat_updated(controller, {"percent": 40, "charging": False})

            main.devices[DEVICE_ID]["battery_expires_mono"] = time.monotonic() - 1
            device.send_json({"type": "heartbeat", "battery": {
                "percent": 41.0, "charging": False,
            }})
            receive_until(
                controller,
                lambda frame: frame["type"] == "device_updated"
                and frame["device"].get("battery") is None,
            )
            assert runtime_battery(client) is None
            assert client.get("/devices").json()[DEVICE_ID]["online"] is True

            device.send_json({"type": "heartbeat", "battery": {"percent": 42, "charging": False}})
            heartbeat_updated(controller, {"percent": 42, "charging": False})


def test_ordinary_heartbeats_let_a_battery_reading_expire(client):
    register(client)
    with client.websocket_connect("/ws/controller?protocol=3") as controller:
        controller.receive_json()
        with client.websocket_connect(device_url()) as device:
            device.receive_json()
            receive_until(controller, lambda frame: frame["type"] == "device_online")
            device.send_json({"type": "heartbeat", "battery": {"percent": 65, "charging": False}})
            heartbeat_updated(controller, {"percent": 65, "charging": False})

            # A heartbeat without a battery refreshes presence, not telemetry.
            main.devices[DEVICE_ID]["battery_expires_mono"] = time.monotonic() - 1
            device.send_json({"type": "heartbeat"})
            receive_until(
                controller,
                lambda frame: frame["type"] == "device_updated"
                and frame["device"].get("battery") is None,
            )
            assert runtime_battery(client) is None
            assert client.get("/devices").json()[DEVICE_ID]["online"] is True
            assert "battery" not in main.devices[DEVICE_ID]
            assert "battery_expires_mono" not in main.devices[DEVICE_ID]


def test_replacement_forgets_the_previous_connections_reading(client):
    register(client)
    with client.websocket_connect("/ws/controller?protocol=3") as controller:
        controller.receive_json()
        with client.websocket_connect(device_url()) as first:
            first.receive_json()
            receive_until(controller, lambda frame: frame["type"] == "device_online")
            first.send_json({"type": "heartbeat", "battery": {"percent": 30, "charging": False}})
            heartbeat_updated(controller, {"percent": 30, "charging": False})

            with client.websocket_connect(device_url()) as second:
                second.receive_json()
                online = receive_until(
                    controller, lambda frame: frame["type"] == "device_online",
                )
                assert online["device"]["battery"] is None
                assert runtime_battery(client) is None
                assert "battery" not in main.devices[DEVICE_ID]

                # The replaced socket is closed with 4409 and cannot restore
                # the old reading.
                with pytest.raises(WebSocketDisconnect) as closed:
                    first.receive_json()
                assert closed.value.code == protocol.WS_CLOSE_REPLACED

                second.send_json({"type": "heartbeat", "battery": {
                    "percent": 29, "charging": True,
                }})
                heartbeat_updated(controller, {"percent": 29, "charging": True})
                assert runtime_battery(client) == {"percent": 29, "charging": True}

            # A disconnect is unknown immediately.
            offline = receive_until(controller, lambda frame: frame["type"] == "device_offline")
            assert offline["device_id"] == DEVICE_ID
            assert runtime_battery(client) is None
            assert "battery" not in main.devices[DEVICE_ID]


def test_a_replaced_socket_cannot_write_battery_telemetry():
    main.devices[DEVICE_ID] = {"device_id": DEVICE_ID, "last_seen": "now"}
    main.device_sockets[DEVICE_ID] = object()
    replaced = SimpleNamespace(receive=AsyncMock(side_effect=[
        {"type": "websocket.receive", "text": json.dumps({
            "type": "heartbeat", "battery": {"percent": 12, "charging": False},
        })},
        {"type": "websocket.disconnect"},
    ]))

    asyncio.run(main._device_loop(replaced, DEVICE_ID))

    assert "battery" not in main.devices[DEVICE_ID]
    assert "battery_expires_mono" not in main.devices[DEVICE_ID]


def test_the_sweeper_clears_an_expired_reading_and_broadcasts_once():
    controller = Controller()
    main.controller_sockets.add(controller)
    main.devices[DEVICE_ID] = {
        "device_id": DEVICE_ID, "last_seen": "now",
        "last_seen_mono": time.monotonic(),
        "battery": {"percent": 18, "charging": False},
        "battery_expires_mono": time.monotonic() - 1,
    }
    main.device_sockets[DEVICE_ID] = object()

    asyncio.run(main.hub._sweep_once())

    assert "battery" not in main.devices[DEVICE_ID]
    assert "battery_expires_mono" not in main.devices[DEVICE_ID]
    assert len(controller.frames) == 1
    update = controller.frames[0]
    assert update["type"] == "device_updated"
    assert update["device"]["device_id"] == DEVICE_ID
    assert update["device"]["battery"] is None


def test_a_fresh_report_during_an_expiry_broadcast_is_the_last_frame():
    injected = False

    def inject_fresh(frame):
        nonlocal injected
        if injected or frame["device"]["battery"] is not None:
            return
        injected = True
        main.devices[DEVICE_ID]["battery"] = {"percent": 63, "charging": False}
        main.devices[DEVICE_ID]["battery_expires_mono"] = time.monotonic() + 60

    controller = Controller(on_send=inject_fresh)
    main.controller_sockets.add(controller)
    main.devices[DEVICE_ID] = {
        "device_id": DEVICE_ID, "last_seen": "now",
        "last_seen_mono": time.monotonic(),
        "battery": {"percent": 18, "charging": False},
        "battery_expires_mono": time.monotonic() - 1,
    }
    main.device_sockets[DEVICE_ID] = object()

    asyncio.run(main.hub._sweep_once())

    assert [frame["device"]["battery"] for frame in controller.frames] == [
        None, {"percent": 63, "charging": False},
    ]


def test_battery_is_runtime_only_and_does_not_move_the_durable_etag(client):
    register(client)
    before = config(client)
    with client.websocket_connect("/ws/controller?protocol=3") as controller:
        controller.receive_json()
        with client.websocket_connect(device_url()) as device:
            device.receive_json()
            receive_until(controller, lambda frame: frame["type"] == "device_online")
            device.send_json({"type": "heartbeat", "battery": {"percent": 44, "charging": True}})
            heartbeat_updated(controller, {"percent": 44, "charging": True})

            after = config(client)
            assert after["etag"] == before["etag"]
            assert after["revision"] == before["revision"]
            assert after["runtime"]["devices"][DEVICE_ID]["battery"] == {
                "percent": 44, "charging": True,
            }

            main.checkpoint_devices()
            saved = persist.load_devices()[DEVICE_ID]
            assert "battery" not in saved
            assert "battery_expires_mono" not in saved
            assert "battery" not in json.dumps(saved)
            assert config(client)["etag"] == before["etag"]
