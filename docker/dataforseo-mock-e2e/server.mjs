// Stands in for DataForSEO (https://docs.dataforseo.com/v3), where go-svc gets search volumes and
// rankings for the domain pages. go-svc is unchanged: it calls https://api.dataforseo.com, and
// docker/mock-gateway-e2e answers there.
//
// - Port 4291 is the API. Every answer about a domain comes from the rankings that a test gave it,
//   so a test knows each number on the page. A domain without rankings has no results.
//   Keyword ideas are made from the seed: 25 of them, with volumes that fall by 100.
// - Words in a keyword change the answer (go-svc sends keywords in lower case, so case is ignored):
//     MOCK_SEO_BUSY   429, too many requests
//     MOCK_SEO_FAIL   the task fails, as it does when DataForSEO has a problem of its own
//     MOCK_SEO_EMPTY  no results
// - Tests use the control API on plain HTTP port 4290:
//     POST /rankings { domain, locationCode, rankings }   replaces the rankings of a domain in a
//       country. A ranking is { keyword, rank, volume, traffic, path }
//     GET /requests?text=<text>   the bodies of the requests that contain a text, as { path, body }
import { createServer } from "node:http";

const CONTROL_PORT = 4290;
const API_PORT = 4291;
const IDEA_COUNT = 25;
/** Older requests are forgotten, so a long run does not fill the memory. */
const MAX_RECORDED_REQUESTS = 10_000;

/** Rankings by "<domain> <location code>". */
const rankings = new Map();
const recorded = [];

const rankingsKey = (domain, locationCode) => `${domain.toLowerCase()} ${locationCode}`;

function sendJson(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function keywordIdeas({ keywords: [seed], limit }) {
  const names = [seed, `best ${seed}`, `${seed} price`];
  for (let number = names.length + 1; number <= IDEA_COUNT; number += 1) {
    names.push(`${seed} ${number}`);
  }
  return names.slice(0, limit).map((keyword, index) => {
    const volume = 5000 - index * 100;
    return {
      keyword,
      keyword_info: {
        search_volume: volume,
        cpc: 1.25,
        competition: 0.4,
        monthly_searches: [
          { year: 2026, month: 10, search_volume: volume - 50 },
          { year: 2026, month: 11, search_volume: volume },
        ],
      },
      keyword_properties: { keyword_difficulty: 30 + index },
      search_intent_info: { main_intent: index === 2 ? "commercial" : "informational" },
    };
  });
}

const rankingsOf = ({ target, location_code: locationCode }) =>
  rankings.get(rankingsKey(target, locationCode)) ?? [];
const pageUrl = (domain, path = "/") => `https://${domain}${path}`;
const totalTraffic = (rows) => rows.reduce((total, { traffic = 0 }) => total + traffic, 0);

function domainRankOverview(task) {
  const rows = rankingsOf(task);
  if (rows.length === 0) {
    return [];
  }
  const between = (first, last) => rows.filter(({ rank }) => rank >= first && rank <= last).length;
  return [
    {
      metrics: {
        organic: {
          pos_1: between(1, 1),
          pos_2_3: between(2, 3),
          pos_4_10: between(4, 10),
          count: rows.length,
          etv: totalTraffic(rows),
        },
      },
    },
  ];
}

function rankedKeywords(task) {
  return rankingsOf(task)
    .toSorted((a, b) => b.volume - a.volume)
    .slice(0, task.limit)
    .map(({ keyword, rank, volume, traffic = 0, path }) => ({
      keyword_data: { keyword, keyword_info: { search_volume: volume } },
      ranked_serp_element: {
        serp_item: { rank_absolute: rank, etv: traffic, url: pageUrl(task.target, path) },
      },
    }));
}

function relevantPages(task) {
  const byPage = Map.groupBy(rankingsOf(task), ({ path }) => pageUrl(task.target, path));
  return [...byPage]
    .map(([page, rows]) => ({
      page_address: page,
      metrics: { organic: { count: rows.length, etv: totalTraffic(rows) } },
    }))
    .toSorted((a, b) => b.metrics.organic.etv - a.metrics.organic.etv)
    .slice(0, task.limit);
}

/** The search results page of a keyword: every domain that ranks for it in the country. */
function searchResults({ keyword, location_code: locationCode, depth }) {
  const found = [];
  for (const [key, rows] of rankings) {
    const [domain, location] = key.split(" ");
    const row = rows.find((entry) => entry.keyword.toLowerCase() === keyword.toLowerCase());
    if (row && Number(location) === locationCode && row.rank <= depth) {
      found.push({
        type: "organic",
        rank_group: row.rank,
        rank_absolute: row.rank,
        domain,
        url: pageUrl(domain, row.path),
        title: `${row.keyword} at ${domain}`,
        description: `Everything about ${row.keyword}.`,
      });
    }
  }
  return found.toSorted((a, b) => a.rank_group - b.rank_group);
}

const ENDPOINTS = {
  "/v3/dataforseo_labs/google/keyword_ideas/live": keywordIdeas,
  "/v3/dataforseo_labs/google/domain_rank_overview/live": domainRankOverview,
  "/v3/dataforseo_labs/google/ranked_keywords/live": rankedKeywords,
  "/v3/dataforseo_labs/google/relevant_pages/live": relevantPages,
  "/v3/serp/google/organic/live/advanced": searchResults,
};

/** DataForSEO answers 200 also when a task failed. The code of the task says which it was. */
function sendTask(res, path, { code = 20000, message = "Ok.", items = [] }) {
  const succeeded = code === 20000;
  sendJson(res, 200, {
    status_code: 20000,
    status_message: "Ok.",
    tasks: [
      {
        id: "e2e",
        status_code: code,
        status_message: message,
        cost: succeeded ? 0.01 : 0,
        result_count: succeeded ? 1 : 0,
        path: path.slice(1).split("/"),
        result: succeeded ? [{ total_count: items.length, items_count: items.length, items }] : null,
      },
    ],
  });
}

async function handleApi(req, res) {
  const path = new URL(req.url, "http://localhost").pathname;
  const endpoint = ENDPOINTS[path];
  if (req.method !== "POST" || !endpoint) {
    console.error(`dataforseo-mock: no reply for ${req.method} ${path}`);
    sendJson(res, 404, { status_code: 40400, status_message: "Not Found." });
    return;
  }
  if (!req.headers.authorization?.startsWith("Basic ")) {
    sendJson(res, 401, { status_code: 40100, status_message: "You are not authorized." });
    return;
  }
  const [task] = await readJson(req);
  const text = JSON.stringify(task).toLowerCase();
  recorded.push({ path, body: task });
  if (recorded.length > MAX_RECORDED_REQUESTS) {
    recorded.shift();
  }
  if (text.includes("mock_seo_busy")) {
    sendJson(res, 429, { status_code: 40202, status_message: "Rate limit per minute exceeded." });
  } else if (text.includes("mock_seo_fail")) {
    sendTask(res, path, { code: 50000, message: "Internal Error." });
  } else {
    sendTask(res, path, { items: text.includes("mock_seo_empty") ? [] : endpoint(task) });
  }
}

async function handleControl(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true });
    return;
  }
  if (req.method === "GET" && url.pathname === "/requests") {
    const text = url.searchParams.get("text") ?? "";
    sendJson(res, 200, {
      requests: recorded.filter(({ body }) => JSON.stringify(body).includes(text)),
    });
    return;
  }
  if (req.method === "POST" && url.pathname === "/rankings") {
    const body = await readJson(req);
    if (typeof body.domain !== "string" || !body.locationCode || !Array.isArray(body.rankings)) {
      sendJson(res, 400, { error: "domain, locationCode and rankings are required" });
      return;
    }
    rankings.set(rankingsKey(body.domain, body.locationCode), body.rankings);
    sendJson(res, 200, { ok: true });
    return;
  }
  sendJson(res, 404, { error: "not_found" });
}

/** Answers 500 when a handler throws, instead of stopping the mock. */
const guard = (handler) => (req, res) => {
  handler(req, res).catch((error) => {
    console.error("dataforseo-mock:", error);
    if (!res.headersSent) {
      sendJson(res, 500, { status_code: 50000, status_message: "Internal Error." });
    }
  });
};

for (const [name, handler, port] of [
  ["API", handleApi, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`dataforseo-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
