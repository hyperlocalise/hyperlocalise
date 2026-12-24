// Stands in for Slack with Vercel's emulator (https://github.com/vercel-labs/emulate): messages,
// threads, channels, reactions, people, files, OAuth and signed events.
//
// - The app calls https://slack.com. docker/mock-gateway-e2e answers there and passes each call on to
//   port 4120, so the code under test is unchanged. Tests and their browser use the port itself.
// - The app lets one Hyperlocalise workspace connect a Slack workspace, and the emulator holds one
//   Slack workspace. So there is an emulator for each one a test makes, and a call goes to the one
//   that issued its token, its OAuth code or the id in it.
// - One Slack workspace is always there: Hyperlocalise's own, where Slack Connect channels are made.
//
// What this adds to the emulator:
//
// - conversations.inviteShared, the Slack Connect invitation. It is recorded, and no email is sent.
// - GET calls to the Web API. Slack answers them, and the emulator only takes POST for most methods.
// - A bot posts only to channels it is in, since the app does not ask for `chat:write.public`. The
//   emulator lets it post to every public channel.
// - A method nobody knows gets `unknown_method`, as from Slack, and a log line.
// - Slack that is busy, on demand: see below.
// - Events only from the channels that the bot is in.
//
// Test controls, on the same port:
//
//   POST /_e2e/workspaces                    { name, people: [{ name, email }], channels: ["name"] }
//                                            makes a Slack workspace, where everyone is in each
//                                            channel and the app is in none. Answers its ids, and a
//                                            token to act as each person. A person with `outsider`
//                                            is from another Slack workspace. A channel can also be
//                                            { name, isPrivate }, and one with an outsider is shared
//   GET  /_e2e/workspaces/{teamId}/channels  its channels, with members and Slack Connect invitations
//   POST /_e2e/workspaces/{teamId}/busy      { messages: 2 }: the app's next messages are turned away
//                                            with 429, to be sent again after a second. GET says
//                                            how many are left
import { randomBytes, randomUUID } from "node:crypto";
import { createServer as createHttpServer } from "node:http";

import { createServer as createEmulator } from "@emulators/core";
import { getSlackStore, seedFromConfig, slackPlugin } from "@emulators/slack";

const PORT = 4120;
/** Where the app finds Slack. File addresses in the emulator's answers start with it. */
const SLACK_URL = "https://slack.com";
/** What the app hears about. The others the emulator sends are not part of the app's subscription. */
const APP_EVENTS = ["app_mention", "message"];

function setting(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const EVENTS_URL = setting("SLACK_EVENTS_URL");
const SLACK_APP = {
  client_id: setting("SLACK_CLIENT_ID"),
  client_secret: setting("SLACK_CLIENT_SECRET"),
  name: "Hyperlocalise",
  redirect_uris: [setting("SLACK_REDIRECT_URI")],
};
const SIGNING_SECRET = setting("SLACK_SIGNING_SECRET");

/** Hyperlocalise's own Slack workspace, and what SLACK_CONNECT_BOT_TOKEN may do there. */
const HOST_TEAM_ID = "T0HYPERLOCALISE";
const HOST_SCOPES = [
  "channels:manage",
  "channels:read",
  "conversations.connect:write",
  "groups:read",
  "groups:write",
];

/** teamId -> { app, store, connectInvites, busy } */
const workspaces = new Map();

const slackId = (prefix) => `${prefix}${randomBytes(5).toString("hex").toUpperCase()}`;

// ---- Slack workspaces ---------------------------------------------------------------------------

/** The emulator's Slack, with the Slack Connect invitation it lacks. */
function pluginWithSlackConnect(connectInvites) {
  return {
    ...slackPlugin,
    // The emulator's own limit is 5,000 calls an hour for each token. Slack's work differently.
    rateLimit: false,
    register(app, store, ...rest) {
      slackPlugin.register(app, store, ...rest);
      app.post("/api/conversations.inviteShared", async (c) => {
        const refuse = (error, more) => c.json({ ok: false, error, ...more });
        const user = c.get("authUser");
        if (!user) return refuse("not_authed");
        if (!user.scopes.includes("conversations.connect:write")) {
          return refuse("missing_scope", {
            needed: "conversations.connect:write",
            provided: user.scopes.join(","),
          });
        }
        const { channel: channelId, emails, external_limited: externalLimited = true } =
          await c.req.json().catch(() => ({}));
        const channel = getSlackStore(store).channels.findOneBy("channel_id", channelId ?? "");
        if (!channel) return refuse("channel_not_found");
        if (channel.is_archived) return refuse("is_archived");
        if (!channel.members.includes(user.login)) return refuse("not_in_channel");
        // Slack takes one person at a time, in a list.
        if (!Array.isArray(emails) || emails.length !== 1 || !emails[0]?.includes("@")) {
          return refuse("invalid_arguments");
        }
        const invite = { id: slackId("I"), channelId, email: emails[0], externalLimited };
        connectInvites.push(invite);
        return c.json({ ok: true, invite_id: invite.id, is_legacy_shared_channel: false });
      });
    },
  };
}

function createWorkspace({ teamId = slackId("T"), name, people = [], channels = [] }) {
  const connectInvites = [];
  const { app, store, webhooks } = createEmulator(pluginWithSlackConnect(connectInvites), {
    port: PORT,
    baseUrl: SLACK_URL,
  });
  const slack = getSlackStore(store);
  slack.teams.insert({ team_id: teamId, name, domain: teamId.toLowerCase() });
  const members = people.map((person) => ({ ...person, token: `xoxp-${randomUUID()}` }));
  // In this order: a channel takes in everyone there is so far, and a token needs its person.
  seedFromConfig(store, SLACK_URL, {
    users: members.map((person) => ({
      name: person.name,
      real_name: person.name,
      email: person.email,
      // Slack does not give the app the email of someone from another workspace.
      ...(person.outsider
        ? { team_id: slackId("T"), is_stranger: true, profile: { email: null } }
        : {}),
    })),
  });
  for (const person of members) {
    const user = slack.users.findOneBy("name", person.name);
    if (person.id) slack.users.update(user.id, { user_id: person.id });
    person.id = person.id ?? user.user_id;
  }
  seedFromConfig(store, SLACK_URL, {
    channels: channels.map((channel) => ({
      name: channel.name ?? channel,
      is_private: channel.isPrivate === true,
      is_ext_shared: people.some(({ outsider }) => outsider),
    })),
    oauth_apps: [SLACK_APP],
    tokens: members.map((person) => ({ token: person.token, type: "user", user_id: person.id })),
    signing_secret: SIGNING_SECRET,
    // As in Slack, a call without its scope fails, and so does a token nobody issued.
    strict_scopes: true,
  });
  const workspace = { app, store, connectInvites, busy: 0 };
  workspaces.set(teamId, workspace);
  return {
    workspace,
    webhooks,
    details: {
      teamId,
      botUserId: slack.installations.all()[0].bot_user_id,
      people: members.map(({ id, email, token }) => ({ id, email, token })),
      channels: slack.channels.all().map((channel) => ({
        id: channel.channel_id,
        name: channel.name,
      })),
    },
  };
}

function createCustomerWorkspace(input) {
  const { workspace, webhooks, details } = createWorkspace(input);
  // Slack tells an app only about the channels its bot is in. The emulator tells it about all.
  const dispatch = webhooks.dispatch.bind(webhooks);
  webhooks.dispatch = async (type, action, payload, ...rest) => {
    const channel = getSlackStore(workspace.store).channels.findOneBy(
      "channel_id",
      payload.event?.channel ?? "",
    );
    if (channel && !channel.members.includes(details.botUserId)) return;
    await dispatch(type, action, payload, ...rest);
  };
  webhooks.register({ url: EVENTS_URL, events: APP_EVENTS, active: true, owner: "slack" });
  return details;
}

function createHostWorkspace() {
  const { workspace, details } = createWorkspace({
    teamId: HOST_TEAM_ID,
    name: "Hyperlocalise",
    people: setting("SLACK_CONNECT_HOST_USER_IDS")
      .split(",")
      .map((id) => ({ id, name: id.toLowerCase(), email: `${id.toLowerCase()}@hyperlocalise.local` })),
  });
  seedFromConfig(workspace.store, SLACK_URL, {
    tokens: [
      {
        token: setting("SLACK_CONNECT_BOT_TOKEN"),
        type: "bot",
        user_id: details.botUserId,
        bot_user_id: details.botUserId,
        scopes: HOST_SCOPES,
      },
    ],
  });
}

function listChannels({ store, connectInvites }) {
  return getSlackStore(store)
    .channels.all()
    .map((channel) => ({
      id: channel.channel_id,
      name: channel.name,
      isPrivate: channel.is_private,
      purpose: channel.purpose.value,
      members: channel.members,
      connectInvites: connectInvites
        .filter(({ channelId }) => channelId === channel.channel_id)
        .map(({ id, email, externalLimited }) => ({ id, email, externalLimited })),
    }));
}

// ---- Which Slack workspace a call is for --------------------------------------------------------

/** The Slack workspace with this record, such as a token it issued. */
function workspaceWith(collection, field, value) {
  if (!value) return undefined;
  return [...workspaces.values()].find(({ store }) =>
    getSlackStore(store)[collection].findOneBy(field, value),
  );
}

/** The Slack workspace that made this OAuth code. The emulator keeps codes outside its collections. */
function workspaceWithCode(code) {
  return [...workspaces.values()].find(({ store }) =>
    store.getData("slack.oauth.pendingCodes")?.has(code),
  );
}

function findWorkspace(request, url, body) {
  const form = () => new URLSearchParams(body.toString("utf8"));
  switch (url.pathname) {
    case "/oauth/v2/authorize":
      // Slack's own parameter for the workspace to install to. The app leaves it out, so tests add
      // it, as a person picks the workspace on Slack's page.
      return workspaces.get(url.searchParams.get("team"));
    case "/oauth/v2/authorize/callback":
      return workspaceWith("users", "user_id", form().get("user_id"));
    case "/api/oauth.v2.access":
      return workspaceWithCode(form().get("code"));
  }
  const upload = /^\/upload\/v1\/([^/]+)$/.exec(url.pathname);
  if (upload) return workspaceWith("fileUploadSessions", "file_id", upload[1]);
  // The fonts of the emulator's pages.
  if (url.pathname.startsWith("/_emulate/")) return workspaces.get(HOST_TEAM_ID);
  return workspaceWith("tokens", "token", tokenOf(request));
}

const tokenOf = (request) =>
  /^Bearer (.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];

/** Whether the app itself calls, not a person. */
const isApp = ({ store }, request) =>
  getSlackStore(store).tokens.findOneBy("token", tokenOf(request))?.token_type === "bot";

/** Whether this call posts a bot's message to a channel that the bot is not in. */
function postsFromOutside({ store }, request, url, body) {
  if (url.pathname !== "/api/chat.postMessage") return false;
  const slack = getSlackStore(store);
  const token = slack.tokens.findOneBy("token", tokenOf(request));
  if (token?.token_type !== "bot") return false;
  const text = body.toString("utf8");
  const channelId = request.headers.get("content-type")?.startsWith("application/json")
    ? JSON.parse(text).channel
    : new URLSearchParams(text).get("channel");
  const channel = slack.channels.findOneBy("channel_id", channelId ?? "");
  return Boolean(channel) && !channel.members.includes(token.user_id);
}

async function handleSlack(request, url, body) {
  const isMethod = url.pathname.startsWith("/api/");
  const slackError = (error) => Response.json({ ok: false, error });
  const workspace = findWorkspace(request, url, body);
  if (!workspace) {
    console.error(`slack-mock: no Slack workspace for ${request.method} ${url.pathname}`);
    if (url.pathname === "/api/oauth.v2.access") return slackError("invalid_code");
    if (isMethod) {
      return slackError(request.headers.has("authorization") ? "invalid_auth" : "not_authed");
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  }

  if (postsFromOutside(workspace, request, url, body)) return slackError("not_in_channel");
  if (workspace.busy > 0 && url.pathname === "/api/chat.postMessage" && isApp(workspace, request)) {
    workspace.busy -= 1;
    return Response.json(
      { ok: false, error: "ratelimited" },
      { status: 429, headers: { "retry-after": "1" } },
    );
  }

  let forwarded = new Request(url, {
    method: request.method,
    headers: request.headers,
    body: body.length > 0 ? body : undefined,
  });
  if (isMethod && request.method === "GET") {
    const headers = new Headers(request.headers);
    headers.set("content-type", "application/x-www-form-urlencoded");
    forwarded = new Request(new URL(url.pathname, url), {
      method: "POST",
      headers,
      body: url.searchParams.toString(),
    });
  }
  const response = await workspace.app.fetch(forwarded);
  if (isMethod && response.status === 404) {
    console.error(`slack-mock: unknown method ${url.pathname}`);
    return slackError("unknown_method");
  }
  return response;
}

// ---- Server -------------------------------------------------------------------------------------

function handleControl(request, url, body) {
  if (request.method === "POST" && url.pathname === "/_e2e/workspaces") {
    return Response.json(createCustomerWorkspace(JSON.parse(body.toString("utf8"))), {
      status: 201,
    });
  }
  const [, teamId, control] = /^\/_e2e\/workspaces\/([^/]+)\/(\w+)$/.exec(url.pathname) ?? [];
  const workspace = workspaces.get(teamId);
  if (request.method === "GET" && workspace && control === "channels") {
    return Response.json({ channels: listChannels(workspace) });
  }
  if (workspace && control === "busy") {
    if (request.method === "POST") workspace.busy = JSON.parse(body.toString("utf8")).messages;
    return Response.json({ busy: workspace.busy });
  }
  return Response.json({ error: "not_found" }, { status: 404 });
}

async function handle(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  // Not `connection` and the like, which belong to this hop.
  const headers = new Headers();
  for (const name of ["accept", "authorization", "content-type", "user-agent"]) {
    if (req.headers[name]) headers.set(name, req.headers[name]);
  }
  const request = { method: req.method, headers };

  let response;
  if (url.pathname === "/health") response = Response.json({ ok: true });
  else if (url.pathname.startsWith("/_e2e/")) response = handleControl(request, url, body);
  else response = await handleSlack(request, url, body);

  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

createHostWorkspace();
createHttpServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error("slack-mock:", error);
    if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "slack_mock_failed" }));
  });
}).listen(PORT, "0.0.0.0", () => console.log(`slack-mock: Slack on port ${PORT}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
