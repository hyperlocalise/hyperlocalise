// Stands in for the MCP servers of Ahrefs (https://docs.ahrefs.com/docs/mcp) and Semrush
// (https://developer.semrush.com/api/basics/semrush-mcp), where an automation looks up keywords. The
// app is unchanged: it calls https://api.ahrefs.com and https://mcp.semrush.com, and
// docker/mock-gateway-e2e answers there.
//
// - Port 4401 has both servers, over streamable HTTP without sessions or streams: Ahrefs at /mcp/mcp,
//   with "Authorization: Bearer <key>", and Semrush at /v2/mcp, with "Authorization: Apikey <key>".
//   Each tool answers from the keywords that a test gave the key, so a test knows every number. A
//   keyword it was not given has no rows. A key of the other service, or that no test made, gets 401.
//     Ahrefs has keywords-explorer-overview. Of its inputs the mock reads `country` and `keywords`.
//     Semrush has keyword_research, which names the reports, get_report_schema, and execute_report.
//     Of the reports it has phrase_this, a keyword in one country's database.
// - Tests use the control API on plain HTTP port 4400:
//     PUT /keys/<key> { service, keywords }   makes a key of "ahrefs" or "semrush". A keyword is
//       { keyword, country, volume, difficulty }
//     DELETE /keys/<key>   the service refuses the key from now on. Its calls stay
//     GET /keys/<key>/calls   the tools that were called with the key, oldest first, as
//       { name, arguments }
import { createServer } from "node:http";

const CONTROL_PORT = 4400;
const API_PORT = 4401;

/** Key -> { service, keywords, calls, revoked } */
const keys = new Map();

const text = (value) => ({
  content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
});
const failed = (message) => ({ ...text(message), isError: true });

function findKeyword(keywords, keyword, country) {
  return keywords.find((row) => row.keyword === keyword && row.country === country?.toLowerCase());
}

const string = (description) => ({ type: "string", description });

const PHRASE_THIS = {
  report: "phrase_this",
  description: "Volume and difficulty of one keyword in one regional database",
  params: { phrase: "The keyword", database: "The two-letter code of a country, such as fr" },
};

/** The MCP servers by path. Each tool gets the keywords of the key and its own input. */
const SERVERS = {
  "/mcp/mcp": {
    service: "ahrefs",
    scheme: "Bearer",
    tools: [
      {
        name: "keywords-explorer-overview",
        description: "Provides an overview of keyword metrics in one country.",
        inputSchema: {
          type: "object",
          properties: {
            country: string("A two-letter country code (ISO 3166-1 alpha-2)."),
            select: string("A comma-separated list of columns to return."),
            keywords: string("A comma-separated list of keywords."),
          },
          required: ["country", "select"],
        },
        run(known, { country, select, keywords = "" }) {
          const columns = select.split(",").map((column) => column.trim());
          const rows = keywords
            .split(",")
            .map((keyword) => findKeyword(known, keyword.trim(), country))
            .filter(Boolean);
          return text({
            keywords: rows.map((row) =>
              Object.fromEntries(columns.map((column) => [column, row[column] ?? null])),
            ),
          });
        },
      },
    ],
  },
  "/v2/mcp": {
    service: "semrush",
    scheme: "Apikey",
    tools: [
      {
        name: "keyword_research",
        description: "Lists the reports about keywords. Then call get_report_schema.",
        inputSchema: { type: "object", properties: {} },
        run: () =>
          text([{ report: PHRASE_THIS.report, description: PHRASE_THIS.description }]),
      },
      {
        name: "get_report_schema",
        description: "Describes the params of a report. Then call execute_report.",
        inputSchema: {
          type: "object",
          properties: { report: string("The name of the report.") },
          required: ["report"],
        },
        run: (_known, { report }) =>
          report === PHRASE_THIS.report ? text(PHRASE_THIS) : failed(`Unknown report: ${report}`),
      },
      {
        name: "execute_report",
        description: "Runs a report with the params that get_report_schema describes.",
        inputSchema: {
          type: "object",
          properties: {
            report: string("The name of the report."),
            params: { type: "object", additionalProperties: true },
          },
          required: ["report", "params"],
        },
        run(known, { report, params }) {
          if (report !== PHRASE_THIS.report) {
            return failed(`Unknown report: ${report}`);
          }
          const row = findKeyword(known, params.phrase, params.database);
          return row
            ? text(
                `Keyword;Search Volume;Keyword Difficulty Index\n${row.keyword};${row.volume};${row.difficulty}`,
              )
            : failed("ERROR 50 :: NOTHING FOUND");
        },
      },
    ],
  },
};

function sendJson(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(value === undefined ? "" : JSON.stringify(value));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function answer(server, account, { method, params }) {
  if (method === "initialize") {
    return {
      result: {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: `${server.service}-mock`, version: "1.0.0" },
      },
    };
  }
  if (method === "tools/list") {
    return {
      result: {
        tools: server.tools.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      },
    };
  }
  const tool = method === "tools/call" && server.tools.find(({ name }) => name === params.name);
  if (!tool) {
    return { error: { code: -32601, message: `The mock has no ${method} ${params?.name ?? ""}` } };
  }
  const input = params.arguments ?? {};
  account.calls.push({ name: tool.name, arguments: input });
  const missing = (tool.inputSchema.required ?? []).filter((name) => input[name] === undefined);
  return {
    result:
      missing.length > 0
        ? failed(`Missing input: ${missing.join(", ")}`)
        : tool.run(account.keywords, input),
  };
}

const guard = (handler) => (req, res) => {
  handler(req, res).catch((error) => {
    console.error(error);
    sendJson(res, 500, { error: String(error) });
  });
};

createServer(
  guard(async (req, res) => {
    const server = SERVERS[new URL(req.url, "http://localhost").pathname];
    if (!server) {
      return sendJson(res, 404, { error: `The mock has no ${req.method} ${req.url}` });
    }
    const [scheme, key] = (req.headers.authorization ?? "").split(" ");
    const account = keys.get(key);
    if (scheme !== server.scheme || account?.service !== server.service || account.revoked) {
      return sendJson(res, 401, { error: "Unauthorized" });
    }
    if (req.method !== "POST") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }
    const request = await readJson(req);
    // A notification gets no answer.
    return request.id === undefined
      ? sendJson(res, 202)
      : sendJson(res, 200, {
          jsonrpc: "2.0",
          id: request.id,
          ...answer(server, account, request),
        });
  }),
).listen(API_PORT, "0.0.0.0", () => console.log(`seo-tools-mock: MCP servers on port ${API_PORT}`));

createServer(
  guard(async (req, res) => {
    const { pathname } = new URL(req.url, "http://localhost");
    if (pathname === "/health") {
      return sendJson(res, 200, { status: "ok" });
    }
    const [, key, calls] = /^\/keys\/([^/]+)(\/calls)?$/.exec(pathname) ?? [];
    if (key && !calls && req.method === "PUT") {
      const { service, keywords } = await readJson(req);
      keys.set(key, { service, keywords, calls: [], revoked: false });
      return sendJson(res, 200, {});
    }
    const account = keys.get(key);
    if (account && !calls && req.method === "DELETE") {
      account.revoked = true;
      return sendJson(res, 200, {});
    }
    if (account && calls && req.method === "GET") {
      return sendJson(res, 200, { calls: account.calls });
    }
    return sendJson(res, 404, { error: "not_found" });
  }),
).listen(CONTROL_PORT, "0.0.0.0", () =>
  console.log(`seo-tools-mock: controls on port ${CONTROL_PORT}`),
);
