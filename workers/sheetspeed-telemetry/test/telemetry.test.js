import assert from "node:assert/strict";
import test from "node:test";
import { handleRequest } from "../src/index.js";

const INSTALL = "550e8400-e29b-41d4-a716-446655440000";
const NOW = new Date("2026-11-30T15:04:00.000Z");
const TODAY = "2026-11-30";
const YESTERDAY = "2026-11-29";
const ENDPOINT = "https://sheetspeed.agi-jarvis.com/v1/telemetry";

const DAU_SQL =
  "INSERT INTO dau_days (install_id, ts_day, surface, os, ext_version) VALUES (?, ?, ?, ?, ?) ON CONFLICT (install_id, ts_day, surface) DO UPDATE SET os = excluded.os, ext_version = excluded.ext_version";
const SHORTCUT_SQL =
  "INSERT INTO shortcut_counts (ts_day, shortcut_id, surface, outcome, ext_version, count) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT (ts_day, shortcut_id, surface, outcome, ext_version) DO UPDATE SET count = count + 1";

function mockDb() {
  const batches = [];
  return {
    batches,
    DB: {
      prepare(sql) {
        const statement = { sql, args: [] };
        statement.bind = (...args) => {
          statement.args = args;
          return statement;
        };
        return statement;
      },
      async batch(statements) {
        batches.push(statements.map((statement) => ({ sql: statement.sql, args: [...statement.args] })));
        return statements.map(() => ({ success: true }));
      },
    },
  };
}

function request(method, body, { headers = {}, rawBody = null } = {}) {
  const init = { method, headers: { ...headers } };
  if (rawBody !== null) {
    init.body = rawBody;
    init.duplex = "half";
  } else if (body !== undefined) {
    init.body = typeof body === "string" ? body : JSON.stringify(body);
    if (!init.headers["content-type"]) init.headers["content-type"] = "application/json";
  }
  const req = new Request(ENDPOINT, init);
  const forbidden = new Set(["cf-connecting-ip", "x-forwarded-for", "user-agent", "cookie", "referer"]);
  const originalGet = req.headers.get.bind(req.headers);
  req.headers.get = (name) => {
    if (forbidden.has(String(name).toLowerCase())) {
      throw new Error(`read forbidden header ${name}`);
    }
    return originalGet(name);
  };
  return req;
}

async function post(body, env = mockDb(), extra) {
  const response = await handleRequest(request("POST", body, extra), env, NOW);
  return { response, env };
}

function assertCors(response) {
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("access-control-allow-methods"), "POST, OPTIONS");
  assert.equal(response.headers.get("access-control-allow-headers"), "Content-Type");
  assert.equal(response.headers.get("access-control-max-age"), "86400");
}

test("OPTIONS preflight returns 204 with CORS and does not touch D1", async () => {
  const env = mockDb();
  const response = await handleRequest(
    request("OPTIONS", undefined, {
      headers: {
        "cf-connecting-ip": "203.0.113.9",
        "user-agent": "Mozilla/5.0",
        cookie: "sid=secret",
        referer: "https://docs.google.com/spreadsheets/d/secret",
        "access-control-request-headers": "content-type",
      },
    }),
    env,
    NOW,
  );
  assert.equal(response.status, 204);
  assert.equal(await response.text(), "");
  assertCors(response);
  assert.equal(env.batches.length, 0);
});

test("valid session_ping and shortcut_used batch writes exact D1 statements", async () => {
  const env = mockDb();
  const { response } = await post(
    {
      v: 1,
      install_id: INSTALL,
      os: "mac",
      ext_version: "0.4.8",
      ignored_url: "https://docs.google.com/spreadsheets/d/SHOULD_NOT_STORE",
      events: [
        { event: "session_ping", surface: "sheets", ts_day: TODAY, email: "person@example.com" },
        {
          event: "shortcut_used",
          surface: "docs",
          shortcut_id: "paste.values",
          outcome: "ok",
          ts_day: YESTERDAY,
          document_id: "SECRETDOC",
        },
      ],
    },
    env,
    {
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "203.0.113.10",
        "x-forwarded-for": "203.0.113.10",
        "user-agent": "SheetSpeedTest",
        cookie: "a=b",
        referer: "https://docs.google.com/document/d/secret",
      },
    },
  );
  assert.equal(response.status, 204);
  assert.equal(await response.text(), "");
  assertCors(response);
  assert.equal(env.batches.length, 1);
  assert.deepEqual(env.batches[0], [
    { sql: DAU_SQL, args: [INSTALL, TODAY, "sheets", "mac", "0.4.8"] },
    { sql: DAU_SQL, args: [INSTALL, YESTERDAY, "docs", "mac", "0.4.8"] },
    { sql: SHORTCUT_SQL, args: [YESTERDAY, "paste.values", "docs", "ok", "0.4.8"] },
  ]);
  const shortcut = env.batches[0][2];
  assert.equal(shortcut.args.includes(INSTALL), false);
  assert.match(shortcut.sql, /shortcut_counts \(ts_day, shortcut_id, surface, outcome, ext_version, count\)/);
  assert.doesNotMatch(shortcut.sql, /install_id/);
  const flat = JSON.stringify(env.batches);
  assert.equal(flat.includes("SHOULD_NOT_STORE"), false);
  assert.equal(flat.includes("person@example.com"), false);
  assert.equal(flat.includes("SECRETDOC"), false);
  assert.equal(flat.includes("203.0.113.10"), false);
  assert.equal(flat.includes("SheetSpeedTest"), false);
});

test("flat array and single event shapes are accepted", async () => {
  const singleEnv = mockDb();
  const single = await post(
    {
      v: 1,
      install_id: INSTALL.toUpperCase(),
      os: "cros",
      ext_version: "0.4.8 r65",
      event: "session_ping",
      surface: "slides",
      shortcut_id: "not-stored-on-ping",
      outcome: "ok",
      extra: "stripped",
    },
    singleEnv,
  );
  assert.equal(single.response.status, 204);
  assert.deepEqual(singleEnv.batches[0], [
    { sql: DAU_SQL, args: [INSTALL.toUpperCase(), TODAY, "slides", "cros", "0.4.8 r65"] },
  ]);

  const arrayEnv = mockDb();
  const listed = await post(
    [
      {
        v: 1,
        install_id: INSTALL,
        os: "win",
        ext_version: "0.4.8",
        event: "shortcut_used",
        surface: "sheets",
        shortcut_id: "edit.copy",
        outcome: "fail",
      },
    ],
    arrayEnv,
  );
  assert.equal(listed.response.status, 204);
  assert.deepEqual(arrayEnv.batches[0], [
    { sql: DAU_SQL, args: [INSTALL, TODAY, "sheets", "win", "0.4.8"] },
    { sql: SHORTCUT_SQL, args: [TODAY, "edit.copy", "sheets", "fail", "0.4.8"] },
  ]);
});

test("ts_day is kept for today or yesterday UTC and clamped otherwise", async () => {
  const cases = [
    [TODAY, TODAY],
    [YESTERDAY, YESTERDAY],
    ["2026-11-28", TODAY],
    ["2026-12-01", TODAY],
    ["2026-11-30T00:00:00Z", TODAY],
    ["not-a-day", TODAY],
    [undefined, TODAY],
  ];
  for (const [input, expected] of cases) {
    const env = mockDb();
    const event = {
      v: 1,
      install_id: INSTALL,
      os: "linux",
      ext_version: "0.4.8",
      event: "session_ping",
      surface: "sheets",
    };
    if (input !== undefined) event.ts_day = input;
    const { response } = await post(event, env);
    assert.equal(response.status, 204, `status for ts_day ${input}`);
    assert.equal(env.batches[0][0].args[1], expected, `clamped day for ${input}`);
  }
});

test("invalid JSON, bad UUID, bad event, bad surface, bad outcome, and too many events are 400", async () => {
  const tooMany = Array.from({ length: 26 }, () => ({
    event: "session_ping",
    surface: "sheets",
  }));
  const cases = [
    "{",
    { v: 1, install_id: "not-a-uuid", os: "mac", ext_version: "0.4.8", event: "session_ping", surface: "sheets" },
    { v: 1, install_id: "550e8400-e29b-11d4-a716-446655440000", os: "mac", ext_version: "0.4.8", event: "session_ping", surface: "sheets" },
    { v: "1", install_id: INSTALL, os: "mac", ext_version: "0.4.8", event: "session_ping", surface: "sheets" },
    { v: 1, install_id: INSTALL, os: "mac", ext_version: "0.4.8", event: "page_view", surface: "sheets" },
    { v: 1, install_id: INSTALL, os: "mac", ext_version: "0.4.8", event: "session_ping", surface: "excel" },
    { v: 1, install_id: INSTALL, os: "android", ext_version: "0.4.8", event: "session_ping", surface: "sheets" },
    { v: 1, install_id: INSTALL, os: "mac", ext_version: "v0.4.8", event: "session_ping", surface: "sheets" },
    {
      v: 1,
      install_id: INSTALL,
      os: "mac",
      ext_version: "0.4.8",
      event: "shortcut_used",
      surface: "sheets",
      shortcut_id: "paste values",
      outcome: "ok",
    },
    {
      v: 1,
      install_id: INSTALL,
      os: "mac",
      ext_version: "0.4.8",
      event: "shortcut_used",
      surface: "sheets",
      shortcut_id: "paste.values",
      outcome: "maybe",
    },
    { v: 1, install_id: INSTALL, os: "unknown", ext_version: "0.4.8", events: [] },
    { v: 1, install_id: INSTALL, os: "unknown", ext_version: "0.4.8", events: tooMany },
    [],
    null,
  ];
  for (const body of cases) {
    const env = mockDb();
    const { response } = await post(body, env);
    assert.equal(response.status, 400, `expected 400 for ${JSON.stringify(body).slice(0, 80)}`);
    assert.equal(await response.text(), '{"ok":false}');
    assertCors(response);
    assert.equal(env.batches.length, 0);
    assert.equal(JSON.stringify(env).includes("not-a-uuid"), false);
  }
});

test("exactly 25 events is accepted and 16 KiB is the body ceiling", async () => {
  const events = Array.from({ length: 25 }, (_, index) => ({
    event: "shortcut_used",
    surface: "sheets",
    shortcut_id: `cmd.${index}`,
    outcome: index % 2 === 0 ? "ok" : "fail",
  }));
  const env = mockDb();
  const { response } = await post({ v: 1, install_id: INSTALL, os: "unknown", ext_version: "0.4.8", events }, env);
  assert.equal(response.status, 204);
  assert.equal(env.batches[0].length, 50);

  const over = mockDb();
  const oversized = await post("x".repeat(16385), over);
  assert.equal(oversized.response.status, 413);
  assert.equal(await oversized.response.text(), '{"ok":false}');
  assert.equal(over.batches.length, 0);

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(16385));
      controller.close();
    },
  });
  const streamed = mockDb();
  const streamedResponse = await handleRequest(request("POST", undefined, { rawBody: stream }), streamed, NOW);
  assert.equal(streamedResponse.status, 413);
  assert.equal(streamed.batches.length, 0);
});

test("wrong method returns 405 and does not read the body into D1", async () => {
  const attempts = [
    ["GET", undefined],
    ["PUT", { v: 1, install_id: INSTALL, event: "session_ping" }],
    ["DELETE", { v: 1, install_id: INSTALL, event: "session_ping" }],
  ];
  for (const [method, body] of attempts) {
    const env = mockDb();
    const response = await handleRequest(
      request(method, body, {
        headers: { "cf-connecting-ip": "198.51.100.4", "user-agent": "curl" },
      }),
      env,
      NOW,
    );
    assert.equal(response.status, 405, method);
    assert.equal(await response.text(), '{"ok":false}');
    assertCors(response);
    assert.equal(env.batches.length, 0);
  }
});
