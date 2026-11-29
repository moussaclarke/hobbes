import { md5 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { XMLParser } from "fast-xml-parser";
import { parseTask } from "~/server/utils/parseTask";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface DAVObject {
  data: string;
  url: string;
  etag?: string;
}

interface DigestChallenge {
  realm: string;
  nonce: string;
  qop?: string;
  opaque?: string;
}

// ── XML parser ────────────────────────────────────────────────────────────────

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  processEntities: {
    maxTotalExpansions: 2000,
    maxExpandedLength: 100000,
  },
});

// ── Digest auth ───────────────────────────────────────────────────────────────

const md5Hex = (str: string) => bytesToHex(md5(new TextEncoder().encode(str)));

function parseDigestChallenge(header: string): DigestChallenge {
  const getParam = (key: string) => {
    const match = header.match(new RegExp(`${key}=(?:"([^"]+)"|([^,\\s]+))`));
    return match ? (match[1] ?? match[2]) : "";
  };
  return {
    realm: getParam("realm"),
    nonce: getParam("nonce"),
    qop: getParam("qop") || undefined,
    opaque: getParam("opaque") || undefined,
  };
}

function buildDigestHeader(
  method: string,
  uri: string,
  user: string,
  pass: string,
  challenge: DigestChallenge,
): string {
  const cnonce = Math.random().toString(36).slice(2, 10);
  const nc = "00000001";
  const ha1 = md5Hex(`${user}:${challenge.realm}:${pass}`);
  const ha2 = md5Hex(`${method}:${uri}`);
  // Normalise qop — servers sometimes send "auth,auth-int"; we only support auth
  const qop = challenge.qop
    ?.split(",")
    .map((q) => q.trim())
    .includes("auth")
    ? "auth"
    : undefined;
  const response = qop
    ? md5Hex(`${ha1}:${challenge.nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
    : md5Hex(`${ha1}:${challenge.nonce}:${ha2}`);

  let h = `Digest username="${user}", realm="${challenge.realm}", nonce="${challenge.nonce}", uri="${uri}", response="${response}"`;
  if (qop) h += `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"`;
  if (challenge.opaque) h += `, opaque="${challenge.opaque}"`;
  return h;
}

// ── Module-level cache ────────────────────────────────────────────────────────
// Workers isolates can be reused across requests — caching avoids redundant
// round-trips. The digest challenge is busted on 401 to handle nonce expiry.

let cachedDigest: DigestChallenge | undefined;
const cachedCalendarHrefs = new Map<string, string>();
let cachedCalendarHome: string | undefined;

// ── Auth ──────────────────────────────────────────────────────────────────────

/** Fetches and caches a Digest challenge. Separated from authHeaders so the
 *  side-effecting fetch is explicit and named. */
async function ensureDigestChallenge(): Promise<void> {
  if (cachedDigest) return;
  const config = useRuntimeConfig();
  const probe = await fetch(config.davBase + config.davURI, {
    method: "PROPFIND",
  });
  const wwwAuth = probe.headers.get("www-authenticate");
  if (!wwwAuth) {
    throw createError({
      statusCode: 401,
      message: "CalDAV server did not return a WWW-Authenticate header",
    });
  }
  cachedDigest = parseDigestChallenge(wwwAuth);
}

/** Pure header construction once the challenge is cached. */
async function authHeaders(
  method: string,
  url: string,
): Promise<Record<string, string>> {
  const config = useRuntimeConfig();

  if (config.davAuthMethod === "basic") {
    return {
      Authorization: "Basic " + btoa(`${config.davUser}:${config.davPassword}`),
    };
  }

  await ensureDigestChallenge();
  return {
    Authorization: buildDigestHeader(
      method,
      new URL(url).pathname,
      config.davUser,
      config.davPassword,
      cachedDigest!,
    ),
  };
}

/** Thin fetch wrapper with auth injection.
 *  Retries once on 401 to recover from expired Digest nonces. */
async function davFetch(
  url: string,
  method: string,
  body?: string,
  extra?: Record<string, string>,
): Promise<Response> {
  const doFetch = async () =>
    fetch(url, {
      method,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        ...(await authHeaders(method, url)),
        ...extra,
      },
      body,
    });

  const res = await doFetch();

  if (res.status === 401) {
    // Nonce has expired — bust the cache and retry once
    cachedDigest = undefined;
    return doFetch();
  }

  return res;
}

// ── CalDAV service discovery ──────────────────────────────────────────────────

/** Step 1: PROPFIND root → current-user-principal href. */
async function discoverPrincipal(): Promise<string> {
  const config = useRuntimeConfig();
  const res = await davFetch(
    config.davBase + config.davURI,
    "PROPFIND",
    `<d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>`,
    { Depth: "0" },
  );
  const json = xmlParser.parse(await res.text());
  const href =
    json?.multistatus?.response?.propstat?.prop?.["current-user-principal"]
      ?.href;
  if (!href) {
    throw createError({
      statusCode: 502,
      message: "CalDAV principal discovery failed — unexpected response shape",
    });
  }
  return href;
}

/** Step 2: PROPFIND principal → calendar-home-set href. */
async function discoverCalendarHome(principalHref: string): Promise<string> {
  const config = useRuntimeConfig();
  const res = await davFetch(
    config.davBase + principalHref,
    "PROPFIND",
    `<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
      <d:prop><c:calendar-home-set/></d:prop>
    </d:propfind>`,
    { Depth: "0" },
  );
  const json = xmlParser.parse(await res.text());
  const href =
    json?.multistatus?.response?.propstat?.prop?.["calendar-home-set"]?.href;
  if (!href) {
    throw createError({
      statusCode: 502,
      message:
        "CalDAV calendar-home-set discovery failed — unexpected response shape",
    });
  }
  return href;
}

/** Step 3: PROPFIND calendar home → find calendar matching the given display name. */
async function findCalendar(
  homeHref: string,
  calendar: string,
): Promise<string> {
  const config = useRuntimeConfig();
  const res = await davFetch(
    config.davBase + homeHref,
    "PROPFIND",
    `<d:propfind xmlns:d="DAV:">
      <d:prop><d:displayname/><d:resourcetype/></d:prop>
    </d:propfind>`,
    { Depth: "1" },
  );
  const json = xmlParser.parse(await res.text());
  const responses: any[] = Array.isArray(json?.multistatus?.response)
    ? json.multistatus.response
    : [json?.multistatus?.response].filter(Boolean);

  for (const r of responses) {
    const propstats = Array.isArray(r.propstat) ? r.propstat : [r.propstat];
    for (const ps of propstats) {
      const props = ps?.prop;
      if (!props) continue;
      if (ps.status && !String(ps.status).includes("200")) continue;
      if (
        props.resourcetype?.calendar !== undefined &&
        props.displayname === calendar
      ) {
        if (!r.href) continue;
        return r.href;
      }
    }
  }

  throw createError({
    statusCode: 404,
    message: `Calendar "${calendar}" not found`,
  });
}

/** Runs the 3-step discovery chain and caches the result. */
async function getCalendarHref(calendar: string): Promise<string> {
  const cached = cachedCalendarHrefs.get(calendar);
  if (cached) return cached;
  if (!cachedCalendarHome) {
    const principalHref = await discoverPrincipal();
    cachedCalendarHome = await discoverCalendarHome(principalHref);
  }
  const href = await findCalendar(cachedCalendarHome, calendar);
  cachedCalendarHrefs.set(calendar, href);
  return href;
}

// ── REPORT helper ─────────────────────────────────────────────────────────────

/**
 * Runs a CalDAV REPORT against the calendar and returns DAVObjects.
 * Note: some servers (including some Baikal versions) ignore prop-filter on
 * CATEGORIES server-side, so callers should apply a JS-side fallback filter.
 */
async function report(
  calendarHref: string,
  filterXml: string,
): Promise<DAVObject[]> {
  const config = useRuntimeConfig();
  const res = await davFetch(
    config.davBase + calendarHref,
    "REPORT",
    `<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
      <d:prop><d:getetag/><c:calendar-data/></d:prop>
      <c:filter>${filterXml}</c:filter>
    </c:calendar-query>`,
    { Depth: "1" },
  );

  const json = xmlParser.parse(await res.text());
  const responses: any[] = Array.isArray(json?.multistatus?.response)
    ? json.multistatus.response
    : [json?.multistatus?.response].filter(Boolean);

  const objects: DAVObject[] = [];
  for (const r of responses) {
    const propstats = Array.isArray(r.propstat) ? r.propstat : [r.propstat];
    for (const ps of propstats) {
      const data = ps?.prop?.["calendar-data"];
      if (data) {
        objects.push({
          url: config.davBase + r.href,
          data: String(data),
          etag: ps.prop.getetag?.replace(/"/g, ""),
        });
        break;
      }
    }
  }
  return objects;
}

// ── Public API ────────────────────────────────────────────────────────────────
// Exported as a plain object — the factory pattern was misleading since all
// state is module-level and shared across calls anyway.

const getTasks = async (calendar: string): Promise<DAVObject[]> => {
  const href = await getCalendarHref(calendar);
  const tasks = await report(
    href,
    // Server-side filter; JS-side filter below is a fallback for servers that
    // ignore prop-filter on CATEGORIES
    `<c:comp-filter name="VCALENDAR">
      <c:comp-filter name="VTODO">
        <c:prop-filter name="CATEGORIES">
          <c:text-match negate-condition="yes">private</c:text-match>
        </c:prop-filter>
      </c:comp-filter>
    </c:comp-filter>`,
  );
  const seen = new Set<string>();
  return tasks.reduce<DAVObject[]>((acc, t) => {
    const { id, categories } = parseTask(t);
    if (!id || seen.has(id) || categories?.includes("private")) return acc;
    seen.add(id);
    return [...acc, t];
  }, []);
};

const getTask = async (
  calendar: string,
  uid: string,
): Promise<DAVObject> => {
  const href = await getCalendarHref(calendar);
  const tasks = await report(
    href,
    `<c:comp-filter name="VCALENDAR">
      <c:comp-filter name="VTODO">
        <c:prop-filter name="UID">
          <c:text-match>${uid}</c:text-match>
        </c:prop-filter>
      </c:comp-filter>
    </c:comp-filter>`,
  );
  if (!tasks.length) {
    throw createError({ statusCode: 404, message: "Task not found" });
  }
  return tasks[0];
};

const createTask = async (
  calendar: string,
  vtodo: string,
  filename: string,
): Promise<Response> => {
  const config = useRuntimeConfig();
  const url = config.davBase + (await getCalendarHref(calendar)) + filename;
  return fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      ...(await authHeaders("PUT", url)),
    },
    body: vtodo,
  });
};

const updateTask = async (task: DAVObject): Promise<Response> => {
  const headers: Record<string, string> = {
    "Content-Type": "text/calendar; charset=utf-8",
    ...(await authHeaders("PUT", task.url)),
  };
  if (task.etag) headers["If-Match"] = `"${task.etag}"`;
  return fetch(task.url, { method: "PUT", headers, body: task.data });
};

export default { getTasks, getTask, createTask, updateTask };
