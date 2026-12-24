// Runs the official WorkOS emulator (https://workos.com/docs/cli/emulate) with two things it lacks:
//
// - A control that makes an invitation expire. The emulator's invitations last for days, and its
//   API has no way to end one early without revoking it.
// - The Pipes call that connects a provider with an API key, `PUT /data-integrations/{slug}/api-key`.
//   Asking for the credential later gives that key back, as WorkOS does.
//
// - The emulator is on port 4100, as before.
// - Tests use the control API on plain HTTP port 4090:
//     POST /invitations/{id}/expire   the invitation ended a minute ago
//   Like WorkOS, the emulator works out an invitation's state from that time when it is read.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

import { createEmulator } from "@workos/emulate";
import { getWorkOSStore, workosPlugin } from "@workos/emulate/workos";
import { parse } from "yaml";

const EMULATOR_PORT = 4100;
const CONTROL_PORT = 4090;

const { register } = workosPlugin;
workosPlugin.register = (context) => {
  register(context);
  const { app } = context;
  app.put("/data-integrations/:slug/api-key", async (c) => {
    const { user_id: userId, organization_id: organizationId, secret } = await c.req.json();
    if (!userId || !secret) {
      return c.json({ message: "user_id and secret are required", code: "bad_request" }, 400);
    }
    // The emulator can import an account with a token of its own, or update one it has.
    const query = organizationId ? `?organization_id=${encodeURIComponent(organizationId)}` : "";
    const path = `/user_management/users/${userId}/connected_accounts/${c.req.param("slug")}${query}`;
    const save = (method) =>
      app.request(path, {
        method,
        headers: {
          authorization: c.req.header("authorization") ?? "",
          "content-type": "application/json",
        },
        body: JSON.stringify({ access_token: secret, state: "connected" }),
      });
    let saved = await save("POST");
    if (saved.status === 409) saved = await save("PUT");
    const account = await saved.json();
    if (!saved.ok) return c.json(account, saved.status);
    return c.json({ ...account, auth_method: "api_key", api_key_last_4: secret.slice(-4) });
  });
};

// The same options as apps/hyperlocalise-web/scripts/start-workos-emulator.sh, plus the issuer.
// docker-compose.e2e.yml mounts both files.
const emulator = await createEmulator({
  hostname: "0.0.0.0",
  port: EMULATOR_PORT,
  interactiveAuth: true,
  seed: parse(readFileSync("/app/workos-emulate.config.yaml", "utf8")),
  signingKey: {
    privateKey: readFileSync("/app/workos-emulate-signing-key", "utf8"),
    kid: "hyperlocalise_e2e",
  },
  // The `iss` of its tokens. go-svc requires it to equal the WorkOS URL it calls.
  issuer: "http://workos-emulator:4100",
  // The emulator allows 1,000 requests a minute per API key and answers the rest with 429 and a
  // Retry-After of up to 60 s, which the WorkOS SDK sleeps through. The web app, go-svc, the
  // workers and every parallel test share one key, so a busy run would stall for half a minute.
  requestsPerMinute: 1_000_000,
});
console.log(`workos-emulator: API on port ${EMULATOR_PORT}`);

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { status: "ok" });

  const id = /^\/invitations\/([^/]+)\/expire$/.exec(pathname)?.[1];
  if (!id) return send(res, 404, { error: "not_found" });
  if (req.method !== "POST") return send(res, 405, { error: "method_not_allowed" });

  const { invitations } = getWorkOSStore(emulator.store);
  if (!invitations.get(id)) return send(res, 404, { error: "invitation_not_found" });
  const expiresAt = new Date(Date.now() - 60_000).toISOString();
  invitations.update(id, { expires_at: expiresAt });
  return send(res, 200, { id, expires_at: expiresAt });
}).listen(CONTROL_PORT, () =>
  console.log(`workos-emulator: control on http://localhost:${CONTROL_PORT}`),
);
