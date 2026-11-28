/*
 * Optional Battery Status API in the tablet client, against a fake
 * BatteryManager on an isolated vm fixture.
 *
 *     node tests/client_battery.test.js
 *
 * client.js is an IIFE, so it runs in a `vm` sandbox with a minimal document,
 * window, WebSocket and fetch. The tests read what the server would read: the
 * `battery` field of heartbeat frames. No real wall, hotspot or operating data
 * is touched.
 *
 *   - absent / insecure / rejected / throwing / invalid  -> field omitted
 *   - level 0..1, floor with decimal-error compensation  -> integer percent
 *   - welcome, change and periodic cadence, with dedupe  -> one send per change
 *   - notice only below 10 while discharging             -> accessible status
 *   - reconnect and wake lock                            -> both preserved
 */

"use strict";

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const CLIENT_SOURCE = fs.readFileSync(
    path.join(__dirname, "..", "frontend", "client", "client.js"),
    "utf8"
);

function createHarness(opts = {}) {
    const sockets = [];
    const fetchLog = [];
    const intervals = [];
    const timers = [];
    const calls = { getBattery: 0, wakeLock: 0 };
    let intervalId = 0;
    let timerId = 0;
    let nowMs = 1_000_000;

    class FakeDate extends Date {
        static now() { return nowMs; }
    }

    function setIntervalFake(fn, ms) {
        const rec = { id: ++intervalId, fn, ms, cleared: false };
        intervals.push(rec);
        return rec.id;
    }
    function clearIntervalFake(id) {
        const rec = intervals.find((item) => item.id === id);
        if (rec) rec.cleared = true;
    }
    function setTimeoutFake(fn, ms) {
        const rec = { id: ++timerId, fn, ms, cleared: false };
        timers.push(rec);
        return rec.id;
    }
    function clearTimeoutFake(id) {
        const rec = timers.find((item) => item.id === id);
        if (rec) rec.cleared = true;
    }
    function fire(list, predicate) {
        const matching = list.filter((rec) => !rec.cleared && predicate(rec));
        matching.forEach((rec) => rec.fn());
        return matching.length;
    }

    const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
    const canvas = { width: 0, height: 0, style: {}, setAttribute() {}, getContext: () => ctx };

    const notice = {
        hidden: true,
        textContent: "",
        attributes: {},
        setAttribute(name, value) { this.attributes[name] = String(value); },
        getAttribute(name) {
            return Object.prototype.hasOwnProperty.call(this.attributes, name)
                ? this.attributes[name] : null;
        },
    };

    const document = {
        visibilityState: "visible",
        getElementById(id) { return id === "battery-notice" ? notice : null; },
        documentElement: { clientWidth: 800, clientHeight: 600, style: { setProperty() {} } },
        createElement() { return canvas; },
        body: { appendChild() {} },
        addEventListener() {},
    };

    class MockWebSocket {
        constructor(url) {
            this.url = url;
            this.readyState = 0;
            this.listeners = {};
            this.sent = [];
            sockets.push(this);
        }
        addEventListener(type, fn) {
            (this.listeners[type] = this.listeners[type] || []).push(fn);
        }
        send(data) { this.sent.push(JSON.parse(data)); }
        close() { this.readyState = 3; }
        emit(type, event) {
            for (const fn of this.listeners[type] || []) fn(event);
        }
    }
    MockWebSocket.OPEN = 1;

    const batteryListeners = {};
    const battery = {
        level: opts.level === undefined ? 0.55 : opts.level,
        charging: opts.charging === undefined ? false : opts.charging,
        addEventListener(type, fn) {
            (batteryListeners[type] = batteryListeners[type] || []).push(fn);
        },
        change(level, charging, types) {
            this.level = level;
            this.charging = charging;
            (types || ["levelchange", "chargingchange"]).forEach((type) => {
                for (const fn of batteryListeners[type] || []) fn({});
            });
        },
        listenerCount() {
            return (batteryListeners.levelchange || []).length +
                (batteryListeners.chargingchange || []).length;
        },
    };

    const sentinel = { addEventListener() {}, release() { return Promise.resolve(); } };
    const wakeLock = {
        request() {
            calls.wakeLock++;
            return opts.wakeLockReject
                ? Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" }))
                : Promise.resolve(sentinel);
        },
    };

    const sandbox = {
        console: { log() {}, warn() {}, error() {} },
        setTimeout: setTimeoutFake,
        clearTimeout: clearTimeoutFake,
        setInterval: setIntervalFake,
        clearInterval: clearIntervalFake,
        Date: FakeDate,
        performance,
        URL,
        fetch(url, options) {
            fetchLog.push({ url, body: options && options.body ? JSON.parse(options.body) : null });
            return Promise.resolve({ ok: true, status: 200 });
        },
        WebSocket: MockWebSocket,
        document,
        window: {
            innerWidth: 800,
            innerHeight: 600,
            devicePixelRatio: 1,
            isSecureContext: opts.secure !== false,
            location: { protocol: "https:", host: "wall.test", href: "https://wall.test/client/" },
            addEventListener() {},
        },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        crypto: webcrypto,
    };

    if (opts.battery === false) {
        sandbox.navigator = { wakeLock };
    } else if (opts.battery === "reject") {
        sandbox.navigator = {
            getBattery() { calls.getBattery++; return Promise.reject(new Error("denied")); },
            wakeLock,
        };
    } else if (opts.battery === "throw") {
        sandbox.navigator = {
            getBattery() { calls.getBattery++; throw new Error("boom"); },
            wakeLock,
        };
    } else {
        sandbox.navigator = {
            getBattery() { calls.getBattery++; return opts.batteryPromise || Promise.resolve(battery); },
            wakeLock,
        };
    }

    vm.runInContext(CLIENT_SOURCE, vm.createContext(sandbox), { filename: "client.js" });

    return {
        notice,
        battery,
        sockets,
        fetchLog,
        intervals,
        timers,
        calls,
        socket() { return sockets[sockets.length - 1]; },
        heartbeats(socket) {
            const target = socket || sockets[sockets.length - 1];
            return target.sent.filter((frame) => frame.type === "heartbeat");
        },
        welcome(socket) {
            const target = socket || sockets[sockets.length - 1];
            target.readyState = 1;
            target.emit("message", { data: JSON.stringify({
                type: "welcome", device_id: "x", heartbeat_interval_ms: 15, number: 1,
            }) });
        },
        close(code = 1006) {
            this.socket().emit("close", { code });
        },
        fireHeartbeat() { fire(intervals, (rec) => rec.ms === 15); },
        fireReconnect() { fire(timers, (rec) => rec.ms >= 500 && rec.ms <= 625); },
        activeIntervals() { return intervals.filter((rec) => !rec.cleared); },
    };
}

async function drain() {
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
}

async function started(opts) {
    const harness = createHarness(opts);
    await drain();
    assert.ok(harness.socket(), "client opened its device socket");
    return harness;
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test("without the Battery Status API, heartbeats omit battery and the notice stays hidden", async () => {
    const h = await started({ battery: false });
    assert.equal(h.calls.getBattery, 0);
    h.welcome();
    h.fireHeartbeat();
    const beats = h.heartbeats();
    assert.ok(beats.length > 0, "the existing heartbeat still runs");
    for (const beat of beats) assert.ok(!("battery" in beat), JSON.stringify(beat));
    assert.equal(h.notice.hidden, true);
});

test("an insecure context omits battery and never calls the API", async () => {
    const h = await started({ secure: false });
    h.welcome();
    h.fireHeartbeat();
    assert.equal(h.calls.getBattery, 0, "a plain-HTTP origin must not probe");
    for (const beat of h.heartbeats()) assert.ok(!("battery" in beat));
    assert.equal(h.notice.hidden, true);
});

test("a rejected getBattery leaves the field omitted", async () => {
    const h = await started({ battery: "reject" });
    h.welcome();
    h.fireHeartbeat();
    assert.equal(h.calls.getBattery, 1);
    assert.ok(h.heartbeats().length > 0);
    for (const beat of h.heartbeats()) assert.ok(!("battery" in beat));
});

test("a throwing getBattery leaves the field omitted", async () => {
    const h = await started({ battery: "throw" });
    h.welcome();
    h.fireHeartbeat();
    assert.equal(h.calls.getBattery, 1);
    for (const beat of h.heartbeats()) assert.ok(!("battery" in beat));
});

test("out-of-range or non-boolean readings are omitted", async () => {
    const invalid = await started({ level: 1.5, charging: "yes" });
    invalid.welcome();
    invalid.fireHeartbeat();
    assert.ok(!("battery" in invalid.heartbeats()[0]));
    assert.equal(invalid.notice.hidden, true);

    const nan = await started({ level: NaN, charging: false });
    nan.welcome();
    nan.fireHeartbeat();
    assert.ok(!("battery" in nan.heartbeats()[0]));

    const valid = await started({ level: 0.5, charging: false });
    valid.welcome();
    valid.battery.change(NaN, false);
    valid.fireHeartbeat();
    assert.ok(!("battery" in valid.heartbeats().at(-1)));
    assert.equal(valid.notice.hidden, true, "an invalid reading must clear the notice");
});

test("a late-resolving invalid manager does not send a needless heartbeat", async () => {
    let resolveBattery;
    const pending = new Promise((resolve) => { resolveBattery = resolve; });
    const h = await started({ batteryPromise: pending });
    h.welcome();
    assert.equal(h.heartbeats().length, 0, "welcome cannot report an unavailable battery");
    resolveBattery({ level: 2, charging: true });
    await drain();
    assert.equal(h.heartbeats().length, 0, "an unchanged unavailable state is deduplicated");
    h.fireHeartbeat();
    assert.equal(h.heartbeats().length, 1, "the periodic heartbeat still runs");
    assert.ok(!("battery" in h.heartbeats().at(-1)));
});

test("percent floors level*100 with decimal-error compensation and clamps to 0..100", async () => {
    const h = await started({ level: 0.29 });
    h.welcome();
    assert.deepEqual(h.heartbeats()[0].battery, { percent: 29, charging: false });

    h.battery.change(0.999, false);
    assert.equal(h.heartbeats().at(-1).battery.percent, 99);
    h.battery.change(1, true);
    assert.deepEqual(h.heartbeats().at(-1).battery, { percent: 100, charging: true });
    h.battery.change(0, false);
    assert.equal(h.heartbeats().at(-1).battery.percent, 0);
});

test("welcome sends the initial battery report immediately, before the interval", async () => {
    const h = await started({ level: 0.42, charging: true });
    assert.equal(h.heartbeats().length, 0, "no heartbeat before welcome");
    h.welcome();
    const beats = h.heartbeats();
    assert.equal(beats.length, 1, "one initial report, no interval wait");
    assert.deepEqual(beats[0].battery, { percent: 42, charging: true });
    assert.equal(beats[0].wake_lock, "held", "wake lock reporting is preserved");
});

test("changed reports send once while unchanged events are deduplicated", async () => {
    const h = await started({ level: 0.55, charging: false });
    assert.equal(h.battery.listenerCount(), 2, "levelchange and chargingchange are wired once");
    h.welcome();
    assert.equal(h.heartbeats().length, 1);

    h.battery.change(0.29, false, ["levelchange"]);
    assert.equal(h.heartbeats().length, 2);
    assert.deepEqual(h.heartbeats().at(-1).battery, { percent: 29, charging: false });

    h.battery.change(0.2905, false, ["levelchange"]);
    assert.equal(h.heartbeats().length, 2, "the same displayed percent is not resent");

    h.battery.change(0.29, true, ["chargingchange"]);
    assert.equal(h.heartbeats().length, 3);
    assert.deepEqual(h.heartbeats().at(-1).battery, { percent: 29, charging: true });

    h.fireHeartbeat();
    assert.equal(h.heartbeats().length, 4, "the periodic heartbeat always carries the value");
    assert.deepEqual(h.heartbeats().at(-1).battery, { percent: 29, charging: true });
});

test("the notice appears only below 10 percent while discharging", async () => {
    const h = await started({ level: 0.09, charging: false });
    assert.equal(h.notice.hidden, false);
    assert.equal(h.notice.textContent, "Please charge \u00b7 Battery 9%");

    h.battery.change(0.10, false);
    assert.equal(h.notice.hidden, true, "10 percent is not below the critical threshold");
    h.battery.change(0.05, true);
    assert.equal(h.notice.hidden, true, "a charging tablet is never nagged");
    assert.equal(h.notice.textContent, "", "hiding clears the live region");
    h.battery.change(0.05, false);
    assert.equal(h.notice.textContent, "Please charge \u00b7 Battery 5%",
        "returning to the same percentage is announced again");
    h.battery.change(0.19, false);
    assert.equal(h.notice.hidden, true, "low but not critical stays quiet");
    h.battery.change(0.01, false);
    assert.equal(h.notice.hidden, false);
    assert.equal(h.notice.textContent, "Please charge \u00b7 Battery 1%");
    assert.equal(h.notice.getAttribute("role"), null, "client.js leaves the markup's a11y attributes intact");
});

test("reconnect keeps the value, adds no socket or timer, and re-reports on the new socket", async () => {
    const h = await started({ level: 0.08, charging: false });
    h.welcome();
    const old = h.socket();
    assert.deepEqual(h.heartbeats()[0].battery, { percent: 8, charging: false });
    assert.equal(h.notice.hidden, false);

    h.close();
    await drain();
    /* No levelchange event: the page may have been suspended. The welcome
     * path must read the manager again before it reports on the new socket. */
    h.battery.level = 0.05;
    h.fireReconnect();
    await drain();
    assert.equal(h.sockets.length, 2, "one reconnect socket, no extra socket for battery");
    assert.equal(h.calls.getBattery, 1, "the API is probed once, never re-probed on reconnect");

    const fresh = h.socket();
    assert.equal(h.heartbeats(fresh).length, 0);
    h.welcome(fresh);
    assert.deepEqual(h.heartbeats()[0].battery, { percent: 5, charging: false });
    assert.equal(h.heartbeats(old).length, 1, "the retired socket is silent");
    assert.equal(h.activeIntervals().filter((rec) => rec.ms === 15).length, 1,
        "one heartbeat interval, no battery polling timer");
    h.fireHeartbeat();
    assert.equal(h.heartbeats().at(-1).battery.percent, 5);
});

test("a denied wake lock is still reported alongside battery", async () => {
    const h = await started({ level: 0.3, wakeLockReject: true });
    h.welcome();
    assert.deepEqual(h.heartbeats()[0].battery, { percent: 30, charging: false });
    assert.equal(h.heartbeats()[0].wake_lock, "denied");
});

(async () => {
    let passed = 0;
    for (const { name, fn } of tests) {
        try {
            await fn();
            passed++;
            console.log("ok   - " + name);
        } catch (err) {
            console.log("FAIL - " + name + "\n" + (err && err.stack));
            process.exitCode = 1;
        }
    }
    console.log("\n" + passed + "/" + tests.length + " passed");
    process.exit(process.exitCode || 0);
})();
