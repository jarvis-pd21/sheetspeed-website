/**
 * First-party anonymous product telemetry for SheetSpeed.
 *
 * Privacy invariants:
 * - Never read, store, or log IP, User-Agent, Cookie, Referer, or unknown JSON keys.
 * - shortcut_counts never stores install_id.
 * - Error responses are {"ok":false} and do not echo the request.
 * - Observability is disabled in wrangler.toml so raw requests are not logged.
 */

const MAX_BODY_BYTES = 16384;
const MAX_EVENTS = 25;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHORTCUT_ID = /^[a-zA-Z0-9._:-]{1,64}$/;
const EXT_VERSION = /^\d+\.\d+\.\d+(?:\s+r\d+)?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const SURFACES = new Set(["sheets", "docs", "slides"]);
const OS_FAMILIES = new Set(["mac", "win", "cros", "linux", "unknown"]);
const EVENT_NAMES = new Set(["session_ping", "shortcut_used"]);
const OUTCOMES = new Set(["ok", "fail"]);
const ENVELOPE_KEYS = ["v", "install_id", "os", "ext_version"];

const DAU_SQL =
  "INSERT INTO dau_days (install_id, ts_day, surface, os, ext_version) VALUES (?, ?, ?, ?, ?) ON CONFLICT (install_id, ts_day, surface) DO UPDATE SET os = excluded.os, ext_version = excluded.ext_version";

const SHORTCUT_SQL =
  "INSERT INTO shortcut_counts (ts_day, shortcut_id, surface, outcome, ext_version, count) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT (ts_day, shortcut_id, surface, outcome, ext_version) DO UPDATE SET count = count + 1";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "Content-Type",
  "access-control-max-age": "86400",
};

function empty(status) {
  return new Response(null, { status, headers: CORS });
}

function rejected(status) {
  return new Response(JSON.stringify({ ok: false }), {
    status,
    headers: { ...CORS, "content-type": "application/json; charset=utf-8" },
  });
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function utcDay(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function clampTsDay(value, now) {
  const today = utcDay(now);
  const yesterday = utcDay(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1)));
  if (typeof value === "string" && DAY.test(value) && (value === today || value === yesterday)) {
    return value;
  }
  return today;
}

function pick(event, envelope, key) {
  if (event && Object.prototype.hasOwnProperty.call(event, key)) return event[key];
  if (envelope && Object.prototype.hasOwnProperty.call(envelope, key)) return envelope[key];
  return undefined;
}

function eventList(payload) {
  if (Array.isArray(payload)) {
    return payload.map((event) => ({ envelope: null, event }));
  }
  if (!isPlainObject(payload)) return null;
  if (Object.prototype.hasOwnProperty.call(payload, "events")) {
    if (!Array.isArray(payload.events)) return null;
    const envelope = {};
    for (const key of ENVELOPE_KEYS) {
      if (Object.prototype.hasOwnProperty.call(payload, key)) envelope[key] = payload[key];
    }
    return payload.events.map((event) => ({ envelope, event }));
  }
  return [{ envelope: null, event: payload }];
}

function validateEvent(rawEvent, envelope, now) {
  if (!isPlainObject(rawEvent)) return null;
  const version = pick(rawEvent, envelope, "v");
  const installId = pick(rawEvent, envelope, "install_id");
  const os = pick(rawEvent, envelope, "os");
  const extVersion = pick(rawEvent, envelope, "ext_version");
  const eventName = rawEvent.event;
  const surface = rawEvent.surface;

  if (version !== 1) return null;
  if (typeof installId !== "string" || !UUID_V4.test(installId)) return null;
  if (typeof eventName !== "string" || !EVENT_NAMES.has(eventName)) return null;
  if (typeof surface !== "string" || !SURFACES.has(surface)) return null;
  if (typeof os !== "string" || os.length > 16 || !OS_FAMILIES.has(os)) return null;
  if (typeof extVersion !== "string" || extVersion.length > 24 || !EXT_VERSION.test(extVersion)) return null;

  const record = {
    install_id: installId,
    event: eventName,
    surface,
    os,
    ext_version: extVersion,
    ts_day: clampTsDay(rawEvent.ts_day, now),
  };

  if (eventName === "shortcut_used") {
    const shortcutId = rawEvent.shortcut_id;
    const outcome = rawEvent.outcome;
    if (typeof shortcutId !== "string" || !SHORTCUT_ID.test(shortcutId)) return null;
    if (outcome !== "ok" && outcome !== "fail") return null;
    if (!OUTCOMES.has(outcome)) return null;
    record.shortcut_id = shortcutId;
    record.outcome = outcome;
  }

  return record;
}

async function readLimitedBody(request) {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    if (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY_BYTES) {
      return { error: 413 };
    }
  }
  if (!request.body) return { text: "" };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return { error: 413 };
      }
      chunks.push(value);
    }
  } catch {
    return { error: 400 };
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: new TextDecoder("utf-8", { fatal: false }).decode(bytes) };
}

export async function handleRequest(request, env, now = new Date()) {
  const method = request.method;
  if (method === "OPTIONS") return empty(204);
  if (method !== "POST") return rejected(405);

  const body = await readLimitedBody(request);
  if (body.error) return rejected(body.error);

  let payload;
  try {
    payload = JSON.parse(body.text);
  } catch {
    return rejected(400);
  }

  const listed = eventList(payload);
  if (!listed || listed.length === 0 || listed.length > MAX_EVENTS) return rejected(400);

  const records = [];
  for (const item of listed) {
    const record = validateEvent(item.event, item.envelope, now);
    if (!record) return rejected(400);
    records.push(record);
  }

  if (!env || !env.DB || typeof env.DB.prepare !== "function" || typeof env.DB.batch !== "function") {
    return rejected(500);
  }

  const statements = [];
  for (const record of records) {
    statements.push(
      env.DB.prepare(DAU_SQL).bind(record.install_id, record.ts_day, record.surface, record.os, record.ext_version),
    );
    if (record.event === "shortcut_used") {
      statements.push(
        env.DB.prepare(SHORTCUT_SQL).bind(
          record.ts_day,
          record.shortcut_id,
          record.surface,
          record.outcome,
          record.ext_version,
        ),
      );
    }
  }

  try {
    await env.DB.batch(statements);
  } catch {
    return rejected(500);
  }

  return empty(204);
}

export default {
  async fetch(request, env) {
    return handleRequest(request, env, new Date());
  },
};
