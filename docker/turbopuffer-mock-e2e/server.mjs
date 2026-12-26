// Stands in for the turbopuffer API (https://turbopuffer.com/docs) with the calls that
// internal/guidelines/turbopuffer makes: write, delete by filter and query. Namespaces are in memory.
//
// - TURBOPUFFER_REGION=e2e makes the Go SDK call https://e2e.turbopuffer.com. docker/mock-gateway-e2e
//   answers there and passes each call on, so the code under test is unchanged.
// - There are no vectors. ANN (`["Embed", text]`) returns every row that passes the filters, as a
//   vector search does, ordered by how many of the query's words each holds. BM25 returns only the
//   rows that share a word with the query, in the same order. RRF fuses the rankings.
// - Each namespace keeps the schema its writes send. BM25 needs `full_text_search` on the attribute,
//   ANN with Embed needs `embed`, and an ANN query must use the namespace's distance metric, as the
//   real service requires. A write cannot change an attribute's type.
// - It answers at once and never applies `Prefer: respond-async`, so the SDK does not poll.
// - A filter, ranking or write option that is not listed here gets a 400, so a new one does not pass
//   unnoticed.
// - A row whose text contains MOCK_TURBOPUFFER_FAIL makes its write fail with a 500.
// - GET /_mock/namespaces lists every namespace and its rows, for tests.
import { createServer } from "node:http";

const PORT = 4040;
const FAIL_MARKER = "MOCK_TURBOPUFFER_FAIL";
// The k of reciprocal rank fusion, as turbopuffer uses.
const RRF_K = 60;
const MAX_TOP_K = 10_000;

// Namespace name -> { rows: Map of row id -> row, schema: attribute -> config, distanceMetric }.
const namespaces = new Map();

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function badRequest(message) {
  console.error(`turbopuffer mock: ${message}`);
  return new ApiError(400, message);
}

function namespaceOrThrow(name) {
  const namespace = namespaces.get(name);
  if (!namespace) {
    throw new ApiError(404, `namespace '${name}' was not found`);
  }
  return namespace;
}

/** Adds a write's schema to the namespace's. An attribute keeps its first type. */
function mergeSchema(namespace, schema) {
  if (schema === undefined) return;
  if (typeof schema !== "object" || schema === null || Array.isArray(schema)) {
    throw badRequest("schema must be an object");
  }
  for (const [attribute, config] of Object.entries(schema)) {
    const next = typeof config === "string" ? { type: config } : config;
    const current = namespace.schema[attribute];
    if (current?.type && next?.type && current.type !== next.type) {
      throw badRequest(
        `attribute ${attribute} is ${current.type} and cannot change to ${next.type}`,
      );
    }
    namespace.schema[attribute] = { ...current, ...next };
  }
}

function setDistanceMetric(namespace, metric) {
  if (metric === undefined) return;
  if (namespace.distanceMetric && namespace.distanceMetric !== metric) {
    throw badRequest(
      `the namespace uses ${namespace.distanceMetric} and cannot change to ${metric}`,
    );
  }
  namespace.distanceMetric = metric;
}

// Filters arrive as `[attribute, op, value]`, `["And", [filters]]`, `["Or", [filters]]` or
// `["Not", filter]`.
function matches(row, filter) {
  if (!Array.isArray(filter)) {
    throw badRequest(`unsupported filter ${JSON.stringify(filter)}`);
  }
  const [first, second, third] = filter;
  if (first === "And" && Array.isArray(second) && filter.length === 2) {
    return second.every((part) => matches(row, part));
  }
  if (first === "Or" && Array.isArray(second) && filter.length === 2) {
    return second.some((part) => matches(row, part));
  }
  if (first === "Not" && filter.length === 2) {
    return !matches(row, second);
  }
  if (filter.length !== 3 || typeof first !== "string") {
    throw badRequest(`unsupported filter ${JSON.stringify(filter)}`);
  }
  const value = row[first] ?? null;
  switch (second) {
    case "Eq":
      return value === third;
    case "NotEq":
      return value !== third;
    case "In":
      return Array.isArray(third) && third.includes(value);
    case "NotIn":
      return Array.isArray(third) && !third.includes(value);
    case "Lt":
      return value !== null && value < third;
    case "Lte":
      return value !== null && value <= third;
    case "Gt":
      return value !== null && value > third;
    case "Gte":
      return value !== null && value >= third;
    default:
      throw badRequest(`unsupported filter operator ${JSON.stringify(second)}`);
  }
}

function words(text) {
  return new Set(String(text ?? "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}

// How many of the query's words the attribute contains.
function overlap(row, attribute, query) {
  const rowWords = words(row[attribute]);
  let count = 0;
  for (const word of words(query)) {
    if (rowWords.has(word)) count += 1;
  }
  return count;
}

function byScoreThenId(a, b) {
  return b.score - a.score || String(a.row.id).localeCompare(String(b.row.id));
}

// Returns the matching rows, best first, each with the `$dist` or `$score` turbopuffer adds.
function rank(namespace, rows, rankBy, distanceMetric) {
  if (!Array.isArray(rankBy) || typeof rankBy[0] !== "string") {
    throw badRequest(`unsupported rank_by ${JSON.stringify(rankBy)}`);
  }
  const [attribute, kind, operand] = rankBy;
  if (kind === "BM25" && typeof operand === "string" && rankBy.length === 3) {
    if (!namespace.schema[attribute]?.full_text_search) {
      throw badRequest(`attribute ${attribute} has no full_text_search in the namespace schema`);
    }
    return rows
      .map((row) => ({ row, score: overlap(row, attribute, operand) }))
      .filter(({ score }) => score > 0)
      .sort(byScoreThenId)
      .map(({ row, score }) => ({ row, extra: { $score: score } }));
  }
  if (
    kind === "ANN" &&
    Array.isArray(operand) &&
    operand[0] === "Embed" &&
    typeof operand[1] === "string" &&
    rankBy.length === 3
  ) {
    if (!namespace.schema[attribute]?.embed) {
      throw badRequest(`attribute ${attribute} has no embed in the namespace schema`);
    }
    const metric = distanceMetric ?? namespace.distanceMetric;
    if (metric !== namespace.distanceMetric) {
      throw badRequest(
        `the query uses ${metric} but the namespace uses ${namespace.distanceMetric}`,
      );
    }
    // Every row that passes the filters has a distance; the ones sharing more words come first.
    const queryWords = Math.max(words(operand[1]).size, 1);
    return rows
      .map((row) => ({ row, score: overlap(row, attribute, operand[1]) }))
      .sort(byScoreThenId)
      .map(({ row, score }) => ({ row, extra: { $dist: 1 - score / queryWords } }));
  }
  if ((kind === "asc" || kind === "desc") && rankBy.length === 2) {
    const sign = kind === "asc" ? 1 : -1;
    return [...rows]
      .sort((a, b) => {
        const left = a[attribute] ?? null;
        const right = b[attribute] ?? null;
        if (left === right) return 0;
        if (left === null) return 1;
        if (right === null) return -1;
        return left < right ? -sign : sign;
      })
      .map((row) => ({ row, extra: {} }));
  }
  throw badRequest(`unsupported rank_by ${JSON.stringify(rankBy)}`);
}

function project(row, include) {
  if (include === true) {
    return { ...row };
  }
  if (include === undefined || include === false) {
    return { id: row.id };
  }
  if (!Array.isArray(include)) {
    throw badRequest(`unsupported include_attributes ${JSON.stringify(include)}`);
  }
  const out = { id: row.id };
  for (const attribute of include) {
    if (Object.hasOwn(row, attribute)) out[attribute] = row[attribute];
  }
  return out;
}

const QUERY_KEYS = new Set([
  "rank_by",
  "top_k",
  "limit",
  "filters",
  "include_attributes",
  "distance_metric",
  "consistency",
]);

function topKOf(query) {
  const topK = query.top_k ?? query.limit?.total ?? query.limit;
  if (!Number.isInteger(topK) || topK < 1 || topK > MAX_TOP_K) {
    throw badRequest(`top_k must be between 1 and ${MAX_TOP_K}`);
  }
  return topK;
}

function runQuery(namespace, query) {
  const rows = [...namespace.rows.values()];
  for (const key of Object.keys(query)) {
    if (!QUERY_KEYS.has(key)) throw badRequest(`unsupported query option ${key}`);
  }
  if (query.rank_by === undefined) {
    throw badRequest("the turbopuffer mock needs rank_by");
  }
  const topK = topKOf(query);
  const filtered = query.filters === undefined ? rows : rows.filter((row) => matches(row, query.filters));
  return rank(namespace, filtered, query.rank_by, query.distance_metric).slice(0, topK);
}

function reciprocalRankFusion(rankings, total) {
  const fused = new Map();
  for (const ranking of rankings) {
    ranking.forEach(({ row }, index) => {
      const entry = fused.get(row.id) ?? { row, score: 0 };
      entry.score += 1 / (RRF_K + index + 1);
      fused.set(row.id, entry);
    });
  }
  return [...fused.values()]
    .sort(byScoreThenId)
    .slice(0, total)
    .map(({ row, score }) => ({ row, extra: { $score: score } }));
}

const QUERY_BILLING = { billable_logical_bytes_queried: 0, billable_logical_bytes_returned: 0 };
const QUERY_PERFORMANCE = {
  approx_namespace_size: 0,
  cache_hit_ratio: 1,
  cache_temperature: "hot",
  exhaustive_search_count: 0,
  query_execution_ms: 0,
  server_total_ms: 0,
};

function toRows(ranked, include) {
  return ranked.map(({ row, extra }) => ({ ...project(row, include), ...extra }));
}

function query(name, body) {
  const namespace = namespaceOrThrow(name);
  if (!Array.isArray(body.queries)) {
    return {
      rows: toRows(runQuery(namespace, body), body.include_attributes),
      billing: QUERY_BILLING,
      performance: QUERY_PERFORMANCE,
    };
  }
  for (const key of Object.keys(body)) {
    if (!["queries", "rerank_by", "limit", "consistency"].includes(key)) {
      throw badRequest(`unsupported multi-query option ${key}`);
    }
  }
  const rankings = body.queries.map((subquery) => runQuery(namespace, subquery));
  let results;
  if (body.rerank_by === undefined) {
    results = rankings.map((ranked, index) => ({
      rows: toRows(ranked, body.queries[index].include_attributes),
    }));
  } else if (Array.isArray(body.rerank_by) && body.rerank_by[0] === "RRF") {
    const total = body.limit?.total ?? Math.max(...body.queries.map(topKOf));
    // Every subquery of this mock's callers includes the same attributes.
    results = [{ rows: toRows(reciprocalRankFusion(rankings, total), body.queries[0]?.include_attributes) }];
  } else {
    throw badRequest(`unsupported rerank_by ${JSON.stringify(body.rerank_by)}`);
  }
  return { results, billing: QUERY_BILLING, performance: QUERY_PERFORMANCE };
}

const WRITE_KEYS = new Set(["upsert_rows", "deletes", "delete_by_filter", "distance_metric", "schema"]);

function write(name, body) {
  for (const key of Object.keys(body)) {
    if (!WRITE_KEYS.has(key)) throw badRequest(`unsupported write option ${key}`);
  }
  const upserts = body.upsert_rows ?? [];
  if (!Array.isArray(upserts) || upserts.some((row) => row?.id === undefined || row.id === null)) {
    throw badRequest("every row in upsert_rows needs an id");
  }
  if (upserts.some((row) => JSON.stringify(row).includes(FAIL_MARKER))) {
    throw new ApiError(500, `a row contains ${FAIL_MARKER}`);
  }
  let namespace = namespaces.get(name);
  const created = !namespace;
  if (created) {
    // As the real service: a write with rows creates the namespace, a delete alone does not.
    if (upserts.length === 0) {
      throw new ApiError(404, `namespace '${name}' was not found`);
    }
    namespace = { rows: new Map(), schema: {}, distanceMetric: undefined };
  }
  // Checked before anything changes, so a refused write leaves the namespace as it was.
  const next = { ...namespace, schema: { ...namespace.schema } };
  mergeSchema(next, body.schema);
  setDistanceMetric(next, body.distance_metric);
  namespace.schema = next.schema;
  namespace.distanceMetric = next.distanceMetric;
  if (created) namespaces.set(name, namespace);
  const { rows } = namespace;
  let deleted = 0;
  // Turbopuffer applies delete_by_filter before the upserts of the same request.
  if (body.delete_by_filter !== undefined) {
    for (const [id, row] of rows) {
      if (matches(row, body.delete_by_filter)) {
        rows.delete(id);
        deleted += 1;
      }
    }
  }
  for (const id of body.deletes ?? []) {
    if (rows.delete(id)) deleted += 1;
  }
  for (const row of upserts) {
    rows.set(row.id, { ...row });
  }
  return {
    status: "OK",
    message: "write applied",
    rows_affected: deleted + upserts.length,
    rows_upserted: upserts.length,
    rows_deleted: deleted,
    billing: { billable_logical_bytes_written: 0 },
  };
}

function listNamespaces() {
  return {
    namespaces: [...namespaces].map(([name, namespace]) => ({
      name,
      schema: namespace.schema,
      distanceMetric: namespace.distanceMetric ?? null,
      rows: [...namespace.rows.values()],
    })),
  };
}

async function readJson(request) {
  const chunks = await Array.fromAsync(request);
  const text = Buffer.concat(chunks).toString();
  try {
    return JSON.parse(text || "{}");
  } catch {
    throw badRequest("the body is not JSON");
  }
}

async function answer(request) {
  const url = new URL(request.url, "http://turbopuffer-mock");
  if (request.method === "GET" && url.pathname === "/health") {
    return { status: "ok" };
  }
  if (request.method === "GET" && url.pathname === "/_mock/namespaces") {
    return listNamespaces();
  }
  const route = /^\/v2\/namespaces\/([^/]+)(\/query)?$/.exec(url.pathname);
  if (!route || !["POST", "DELETE"].includes(request.method)) {
    const message = `The turbopuffer mock has no reply for ${request.method} ${request.url}`;
    console.error(message);
    throw new ApiError(404, message);
  }
  if (!request.headers.authorization?.startsWith("Bearer ")) {
    throw new ApiError(401, "an API key is required");
  }
  const name = decodeURIComponent(route[1]);
  if (request.method === "DELETE" && !route[2]) {
    namespaceOrThrow(name);
    namespaces.delete(name);
    return { status: "OK" };
  }
  if (request.method !== "POST") {
    throw new ApiError(404, `The turbopuffer mock has no reply for ${request.method} ${request.url}`);
  }
  const body = await readJson(request);
  return route[2] ? query(name, body) : write(name, body);
}

const server = createServer(async (request, response) => {
  let status = 200;
  let body;
  try {
    body = await answer(request);
  } catch (error) {
    status = error instanceof ApiError ? error.status : 500;
    body = { status: "error", error: error.message };
  }
  // The SDK reads only application/json bodies.
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
});
server.listen(PORT, () => console.log(`turbopuffer mock listening on ${PORT}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
