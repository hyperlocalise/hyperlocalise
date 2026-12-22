// Answers the model calls of the e2e stack. Every reply is worked out from the request, so a test
// knows what to expect:
//
// - a translation is the source text after its target language: "[fr-FR] Welcome back"
// - a chat message "hello" is answered "Mock reply to: hello"
// - a file's string that contains MOCK_AI_DROP_TAGS comes back without its inline tags, every time
// - MOCK_AI_DROP_TAGS_ONCE does so until `hl` says the reply failed its checks
// - a source text or chat message that contains MOCK_AI_FAIL gets an error, as a refused call would
// - MOCK_AI_FAIL_de-DE in a file's string fails its translation to de-DE only
// - a source text with MOCK_AI_BUSY_2 is turned away twice with 429, then translated. Each prompt is
//   counted on its own, so a file string is counted for each language
// - a source text that contains MOCK_AI_KEEP comes back unchanged, as a product name would
// - an automation's agent calls each tool the app asks for, with only the input that tool needs. The
//   issue it creates is titled "Filed by <automation name>"
// - the public chat of an automation answers "hello" with "<automation name> replies to: hello". When
//   the automation has knowledge files it looks "hello" up in them first, and the answer ends with
//   the files that had something: "(from returns.md)"
// - a guideline with MOCK_AI_FORBID_<word> in its text forbids that word, of letters and digits. A
//   guideline check finds a string that contains the word, in the same case, and the explanation
//   quotes it. Any other guideline is never broken. MOCK_AI_FAIL in a checked string fails the check
// - a request that matches nothing here gets an error, so a new kind of call does not pass unnoticed
//
// It answers at two kinds of address and records which one each request used, and with which key:
//
// - 4010, plain HTTP: the managed gateway (AI_GATEWAY_BASE_URL), and its decision models
//   (AI_GATEWAY_EVALUATE_BASE_URL)
// - 443, HTTPS: the AI providers in PROVIDER_HOSTS, which the web app calls with a workspace's own
//   key. docker-compose.e2e.yml points those names here, so such a key never leaves the stack.
//
// Controls, over plain HTTP on 4060:
//
// - GET /requests?contains=<text>: the requests with this text in their body, oldest first, as
//   { service, key, model, status }. `service` is "gateway" or the provider's host name. Without
//   `contains`, `?key=<key>` returns the requests sent with this key.
// - POST /rejected-keys { "key": "..." }: the providers refuse this key from now on, with 401
import { copyFileSync, readFileSync } from "node:fs";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { createServer as createHttpsServer } from "node:https";

import { LLMock } from "./dist/index.js";

const GATEWAY_PORT = 4010;
const PROVIDER_PORT = 443;
const CONTROL_PORT = 4060;
/** Where aimock listens, inside this container only. */
const REPLY_PORT = 4009;
const CERT_DIR = "/app/certs";
const PROVIDER_HOSTS = [
  "api.openai.com",
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
  "api.groq.com",
  "api.mistral.ai",
];
/** Older requests are forgotten, so a long run does not fill the memory. */
const MAX_RECORDED_REQUESTS = 10_000;
/** Where decision models answer, after AI_GATEWAY_EVALUATE_BASE_URL: `decidePath` in internal/aisdk. */
const DECISION_PATH = "/v1/decision-model";
const FORBID_MARKER = /MOCK_AI_FORBID_([\p{L}\p{N}]+)/gu;
const BUSY_MARKER = /MOCK_AI_BUSY_(\d+)/;
const FAIL_MARKER = /MOCK_AI_FAIL(?:_([A-Za-z]{2,3}(?:-[A-Za-z0-9]+)*))?/;

function textOf(message) {
  const content = message?.content ?? "";
  return typeof content === "string"
    ? content
    : content.map((part) => part.text ?? "").join("\n");
}

const translate = (locale, source) =>
  source.includes("MOCK_AI_KEEP") ? source : `[${locale}] ${source}`;
const json = (value) => ({ content: JSON.stringify(value) });
const line = (text, label) => new RegExp(`^${label}: (.+)$`, "m").exec(text)?.[1].trim();

// Inline tags reach the model as hidden tokens, such as \x1eHLHTPH_0123456789AB_0\x1f for HTML.
const withoutTags = (text) => text.replace(/\x1e[^\x1f]*\x1f/g, "");

/** Whether to drop the inline tags of this file string, as a careless model does. */
function dropsTags(source, request) {
  if (!source.includes("MOCK_AI_DROP_TAGS")) {
    return false;
  }
  // `hl` adds this to the system prompt when it asks again.
  const askedAgain = request.messages.some(
    (message) =>
      message.role === "system" && textOf(message).includes("Translation validation failed"),
  );
  return !(source.includes("MOCK_AI_DROP_TAGS_ONCE") && askedAgain);
}

function refuse(message) {
  // 400, because clients try again after a 429 or a 5xx.
  return { error: { message, type: "invalid_request_error" }, status: 400 };
}

/** How often each prompt with a BUSY_MARKER was turned away. */
const turnedAway = new Map();

/** Whether to turn this prompt away once more, as a service with too many requests does. */
function isBusyFor(prompt, times) {
  const count = turnedAway.get(prompt) ?? 0;
  if (count >= times) {
    return false;
  }
  turnedAway.set(prompt, count + 1);
  return true;
}

/**
 * The tool call of an automation's agent. The app forces one planned tool on each model call:
 * `forcedWorkspaceOrchestratorStep` in the web app.
 */
function automationToolCall(automationName, request) {
  const choice = request.tool_choice;
  // OpenAI's Responses API has the name at the top, and Chat Completions inside `function`.
  const name = choice?.name ?? choice?.function?.name;
  if (!name) {
    return refuse("The AI mock only plays an automation whose tools are forced");
  }
  const input =
    name === "create_issue" ? { issues: [{ title: `Filed by ${automationName}` }] } : {};
  return { toolCalls: [{ name, arguments: JSON.stringify(input) }] };
}

/** The first word this guideline passage forbids that the text contains. */
function forbiddenWord(passage, text) {
  return [...passage.matchAll(FORBID_MARKER)]
    .map(([, word]) => word)
    .find((word) => text.includes(word));
}

/**
 * Answers a decision request: a guideline check, `classifyQuestions` in internal/guidelines/check.
 * Question "s2_P1" asks whether the second segment breaks the first passage.
 */
function decide({ stateParts, questions }) {
  const state = stateParts?.length === 1 ? stateParts[0].value : undefined;
  const ids = Object.keys(questions ?? {});
  if (!state?.segments || !state.passages || ids.length === 0) {
    return refuse("The AI mock only decides guideline checks");
  }
  if (FAIL_MARKER.test(JSON.stringify(state.segments))) {
    return refuse("The AI mock was asked to fail");
  }
  const answers = {};
  for (const id of ids) {
    const [, segmentNumber, passageNumber] = /^s(\d+)_P(\d+)$/.exec(id) ?? [];
    const segment = state.segments[segmentNumber - 1];
    const passage = state.passages[passageNumber - 1];
    if (!segment || !passage || questions[id].type !== "boolean") {
      return refuse(`The AI mock does not know the question ${id}`);
    }
    const broken = state.checks.some((field) => forbiddenWord(passage.text, segment[field] ?? ""));
    answers[id] = { type: "boolean", probability: broken ? 1 : 0 };
  }
  return { answers, usage: { inputTokens: 1, outputTokens: 1 } };
}

/** The explanation of a guideline check: `userPrompt` in internal/guidelines/check. */
function explainGuidelines(prompt) {
  const passages = [...prompt.matchAll(/<passage label="(P\d+)">\n([\s\S]*?)\n<\/passage>/g)];
  const fields = line(prompt, "Check these fields")?.split(", ") ?? [];
  const segments = JSON.parse(/\n\nSegments \(JSON\):\n(.+)$/.exec(prompt)?.[1] ?? "[]");
  const findings = [];
  for (const segment of segments) {
    for (const field of fields) {
      for (const [, passage, text] of passages) {
        const quote = forbiddenWord(text, segment[field] ?? "");
        if (quote) {
          const message = `The guideline forbids "${quote}".`;
          findings.push({
            segmentId: segment.id,
            field,
            severity: "warning",
            quote,
            message,
            suggestion: "",
            passage,
          });
        }
      }
    }
  }
  return json({ findings });
}

/** A visitor's message in an automation's public chat: `createWebChatAgentUIStreamResponse`. */
function publicChatReply(automationName, prompt, request) {
  const last = request.messages.at(-1);
  if (last.role !== "tool" && request.tools?.length) {
    return {
      toolCalls: [{ name: "recall_knowledge_files", arguments: JSON.stringify({ query: prompt }) }],
    };
  }
  const { excerpts = [] } = last.role === "tool" ? JSON.parse(textOf(last)) : {};
  const files = excerpts.map(({ filename }) => filename).join(", ");
  return {
    content: `${automationName} replies to: ${prompt.trim()}${files && ` (from ${files})`}`,
  };
}

function reply(request) {
  const prompt = textOf(request.messages.findLast((message) => message.role === "user"));

  // `hl run` in a sandbox: `buildMultiFileConfig` in src/lib/translation/sandbox.ts.
  const fileString = /^Translate from \S+ to (\S+)\.\n\n([\s\S]+)$/.exec(prompt);
  // A string job (`stringTranslationPrompt`) and an editor suggestion (`editorCatRecommendationUser`
  // in go-svc) both end with the source text.
  const source = fileString?.[2] ?? /\n\nSource text:\n\n([\s\S]+)$/.exec(prompt)?.[1];
  const failure = FAIL_MARKER.exec(source ?? prompt);
  if (failure && (!failure[1] || failure[1] === fileString?.[1])) {
    return refuse("The AI mock was asked to fail");
  }
  const busy = BUSY_MARKER.exec(source ?? prompt);
  if (busy && isBusyFor(prompt, Number(busy[1]))) {
    return {
      error: { message: "Too many requests: the AI mock is busy", type: "rate_limit_error" },
      status: 429,
    };
  }
  if (fileString) {
    const translation = translate(fileString[1], source);
    return { content: dropsTags(source, request) ? withoutTags(translation) : translation };
  }
  const targetLocales = line(prompt, "Target locales");
  if (source && targetLocales) {
    const translations = targetLocales
      .split(", ")
      .map((locale) => ({ locale, text: translate(locale, source) }));
    return json({ translations });
  }
  const targetLocale = line(prompt, "Target locale");
  if (source && targetLocale) {
    return json({
      suggestion: translate(targetLocale, source),
      reasoning: "Suggested by the AI mock.",
    });
  }

  if (prompt.startsWith("Guideline passages:\n")) {
    return explainGuidelines(prompt);
  }
  // `composeWebChatInstructions` in the web app. Before the replies below, which go by the message:
  // a visitor may write anything.
  const system = request.messages.find((message) => message.role === "system");
  const chatName = /^You are (.+), a public web-chat agent\.$/m.exec(textOf(system))?.[1];
  if (chatName) {
    return publicChatReply(chatName, prompt, request);
  }

  // The check of a workspace's own key, before it is saved: `validateProviderCredential`.
  if (prompt === "ping") {
    return { content: "pong" };
  }

  // `classifyConversation` before a chat turn.
  if (prompt.startsWith("Classify this Hyperlocalise agent conversation")) {
    return json({
      needsRepositoryTools: false,
      requiresPullRequest: false,
      shouldAskForRepositoryClarification: false,
      continuesRepositoryThread: false,
      currentMessageSpecifiesRepository: false,
      confidence: 1,
    });
  }
  // A run of an automation: `buildWorkspaceOrchestratorUserMessage` in the web app.
  const automationName = /^Execute automation "(.+)" using the planned tools/.exec(prompt)?.[1];
  if (automationName) {
    return automationToolCall(automationName, request);
  }
  // The assistant, which always has tools.
  if (request.tools?.length) {
    return { content: `Mock reply to: ${prompt.trim()}` };
  }
  return refuse(`The AI mock has no reply for this request: ${prompt.slice(0, 200)}`);
}

const mock = new LLMock({ host: "127.0.0.1", port: REPLY_PORT });
mock.on({ endpoint: "chat", predicate: () => true }, (request) => {
  const response = reply(request);
  if (response.error) {
    console.error(response.error.message);
  }
  return response;
});
await mock.start();

const recorded = [];
const rejectedKeys = new Set();

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function sendJson(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

/** The key of a request: a bearer token, or the header Anthropic's own API uses. */
function keyOf(req) {
  return req.headers["x-api-key"] ?? /^Bearer (.+)$/i.exec(req.headers.authorization ?? "")?.[1];
}

function modelOf(body) {
  try {
    return JSON.parse(body).model ?? null;
  } catch {
    return null;
  }
}

/** Records a request to `service`, then answers it with aimock, or refuses its key. */
async function answer(service, req, res) {
  const body = await readBody(req);
  const key = keyOf(req) ?? null;
  const refused = service !== "gateway" && (key === null || rejectedKeys.has(key));
  const entry = { service, key, model: null, status: null, body: "" };
  if (req.method === "POST") {
    entry.body = body.toString("utf8");
    entry.model = modelOf(entry.body);
    recorded.push(entry);
    if (recorded.length > MAX_RECORDED_REQUESTS) {
      recorded.shift();
    }
  }
  if (refused) {
    entry.status = 401;
    sendJson(res, 401, {
      error: {
        message: "Incorrect API key provided.",
        type: "invalid_request_error",
        param: null,
        code: "invalid_api_key",
      },
    });
    return;
  }
  // aimock does not know the gateway's protocol for decisions.
  if (service === "gateway" && req.method === "POST" && req.url === DECISION_PATH) {
    const { error, status = 200, ...decision } = decide(JSON.parse(entry.body));
    if (error) {
      console.error(error.message);
    }
    // The model is only in a header.
    entry.model = req.headers["ai-model-id"] ?? null;
    entry.status = status;
    sendJson(res, status, error ? { error } : decision);
    return;
  }

  const { "transfer-encoding": _chunked, connection: _connection, ...headers } = req.headers;
  const upstream = httpRequest(
    {
      host: "127.0.0.1",
      port: REPLY_PORT,
      method: req.method,
      path: req.url,
      agent: false,
      // The body was read whole, so it goes with its length instead of in chunks.
      headers: {
        ...headers,
        host: `127.0.0.1:${REPLY_PORT}`,
        "content-length": body.length,
      },
    },
    (reply) => {
      entry.status = reply.statusCode;
      res.writeHead(reply.statusCode, reply.headers);
      reply.pipe(res);
    },
  );
  upstream.on("error", (error) => {
    console.error(`${service}: ${error.message}`);
    if (res.headersSent) {
      res.destroy();
    } else {
      sendJson(res, 502, { error: { message: error.message, type: "server_error" } });
    }
  });
  res.on("close", () => {
    if (!res.writableFinished) {
      upstream.destroy();
    }
  });
  upstream.end(body);
}

async function handleProvider(req, res) {
  const host = (req.headers.host ?? "").replace(/:\d+$/, "");
  if (!PROVIDER_HOSTS.includes(host)) {
    sendJson(res, 421, { error: { message: `The AI mock does not serve ${host}` } });
    return;
  }
  await answer(host, req, res);
}

async function handleControl(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/requests") {
    const text = url.searchParams.get("contains");
    const key = url.searchParams.get("key");
    if (!text && !key) {
      sendJson(res, 400, { error: "contains or key is required" });
      return;
    }
    const requests = recorded
      .filter((entry) => (!text || entry.body.includes(text)) && (!key || entry.key === key))
      .map(({ body: _body, ...entry }) => entry);
    sendJson(res, 200, { requests });
    return;
  }
  if (req.method === "POST" && url.pathname === "/rejected-keys") {
    const { key } = JSON.parse((await readBody(req)).toString("utf8"));
    if (typeof key !== "string" || !key) {
      sendJson(res, 400, { error: "key is required" });
      return;
    }
    rejectedKeys.add(key);
    sendJson(res, 200, { rejected: true });
    return;
  }
  sendJson(res, 404, { error: "not_found" });
}

/** Answers 500 when a handler throws, instead of stopping the mock. */
const guard = (handler) => (req, res) => {
  handler(req, res).catch((error) => {
    console.error(error);
    if (res.headersSent) {
      res.destroy();
    } else {
      sendJson(res, 500, { error: { message: String(error), type: "server_error" } });
    }
  });
};

// The CA certificate goes to the shared volume, for web to trust.
copyFileSync(`${CERT_DIR}/ca.pem`, "/ca/ca.pem");

const servers = [
  [createHttpServer(guard((req, res) => answer("gateway", req, res))), GATEWAY_PORT],
  [
    createHttpsServer(
      {
        key: readFileSync(`${CERT_DIR}/server-key.pem`),
        cert: readFileSync(`${CERT_DIR}/server.pem`),
      },
      guard(handleProvider),
    ),
    PROVIDER_PORT,
  ],
  [createHttpServer(guard(handleControl)), CONTROL_PORT],
];
for (const [server, port] of servers) {
  server.listen(port, "0.0.0.0", () => console.log(`AI mock listening on ${port}`));
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    for (const [server] of servers) {
      server.close();
    }
    void mock.stop().then(() => process.exit(0));
  });
}
