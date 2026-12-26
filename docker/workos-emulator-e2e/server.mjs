// Runs the official WorkOS emulator (https://workos.com/docs/cli/emulate) with what it lacks:
//
// - A control that makes an invitation expire. The emulator's invitations last for days, and its
//   API has no way to end one early without revoking it.
// - A control that makes an organization require single sign-on, and one that switches a connection
//   to its identity provider off or on. WorkOS has both in its dashboard only.
// - A control that connects an organization's directory. In WorkOS an admin does it on a setup page,
//   which the emulator only has an address for.
// - The Pipes call that connects a provider with an API key, `PUT /data-integrations/{slug}/api-key`.
//   Asking for the credential later gives that key back, as WorkOS does.
// - What happens to an organization's connected account when the member who connected it leaves: its
//   credentials are cleared, and `state_reason` says why it needs a new sign-in.
// - `GET /data-integrations/{slug}`, which says that a provider is set up. All of them are.
//
// - The emulator is on port 4100, as before.
// - Tests use the control API on plain HTTP port 4090:
//     POST /invitations/{id}/expire           the invitation ended a minute ago
//     POST /organizations/{id}/require-sso    members with an email address at a verified domain of
//                                             the organization must sign in through its connection
//     POST /connections/{id}/deactivate       the identity provider can't be used
//     POST /connections/{id}/activate         it can be used again
//     POST /organizations/{id}/connect-directory
//                                             the organization's people come from a directory
//   Like WorkOS, the emulator works out an invitation's state from that time when it is read.
import { randomUUID } from "node:crypto";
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
  app.get("/data-integrations/:slug", (c) => {
    const slug = c.req.param("slug");
    return c.json({
      object: "data_integration",
      id: `data_integration_${slug}`,
      slug,
      integration_type: slug,
      ownership: "user",
      enabled: true,
      state: "valid",
      auth_methods: ["oauth", "api_key"],
    });
  });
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

/**
 * An organization-owned account whose member is no longer active in the organization. The emulator
 * keeps such an account connected.
 */
function endAccountsOfFormerMembers(store) {
  const { connectedAccounts, organizationMemberships } = getWorkOSStore(store);
  const update = connectedAccounts.update.bind(connectedAccounts);
  // A new sign-in, or new credentials, take the reason away.
  connectedAccounts.update = (id, change) =>
    update(id, change.state === "connected" ? { state_reason: null, ...change } : change);
  const end = ({ user_id: userId, organization_id: organizationId }) => {
    for (const account of connectedAccounts.findBy("organization_id", organizationId)) {
      if (account.user_id !== null || account.established_by_user_id !== userId) continue;
      update(account.id, {
        state: "needs_reauthorization",
        state_reason: "establishing_member_membership_ended",
        access_token: null,
        refresh_token: null,
        token_expires_at: null,
      });
    }
  };
  const remove = organizationMemberships.delete.bind(organizationMemberships);
  organizationMemberships.delete = (id) => {
    const membership = organizationMemberships.get(id);
    const removed = remove(id);
    if (membership) end(membership);
    return removed;
  };
  const change = organizationMemberships.update.bind(organizationMemberships);
  organizationMemberships.update = (id, fields) => {
    const membership = change(id, fields);
    if (membership && membership.status !== "active") end(membership);
    return membership;
  };
}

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
endAccountsOfFormerMembers(emulator.store);
console.log(`workos-emulator: API on port ${EMULATOR_PORT}`);

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

/** What each control changes: the collection, by its name in the path, and the new fields. */
const CONTROLS = {
  "invitations/expire": () => ({ expires_at: new Date(Date.now() - 60_000).toISOString() }),
  "organizations/require-sso": () => ({ require_sso: true }),
  "connections/deactivate": () => ({ state: "inactive" }),
  "connections/activate": () => ({ state: "active" }),
};

/** Connects a directory as its setup page does, with the fields that the emulator's seed gives one. */
function connectDirectory(organization) {
  return getWorkOSStore(emulator.store).directories.insert({
    object: "directory",
    organization_id: organization.id,
    name: `${organization.name} directory`,
    domain: null,
    type: "generic scim v2.0",
    state: "linked",
    external_key: randomUUID(),
  });
}

createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { status: "ok" });

  const [, collection, id, action] = /^\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(pathname) ?? [];
  const isDirectory = collection === "organizations" && action === "connect-directory";
  const change = CONTROLS[`${collection}/${action}`];
  if (!change && !isDirectory) return send(res, 404, { error: "not_found" });
  if (req.method !== "POST") return send(res, 405, { error: "method_not_allowed" });

  const records = getWorkOSStore(emulator.store)[collection];
  const record = records.get(id);
  if (!record) return send(res, 404, { error: `${collection}_not_found` });
  if (isDirectory) return send(res, 200, connectDirectory(record));
  const fields = change();
  records.update(id, fields);
  return send(res, 200, { id, ...fields });
}).listen(CONTROL_PORT, () =>
  console.log(`workos-emulator: control on http://localhost:${CONTROL_PORT}`),
);
