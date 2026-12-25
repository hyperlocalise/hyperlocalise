# WorkOS identity and organization membership

Hyperlocalise treats WorkOS as the authoritative source for organization membership and access. Local tables cache product metadata and stable UUIDs for foreign keys.

## Canonical mappings

| WorkOS                       | Local (`organizations`)                         | Notes                                        |
| ---------------------------- | ----------------------------------------------- | -------------------------------------------- |
| `organization.id`            | `organizations.workos_organization_id`          | Unique upstream key                          |
| `organization.external_id`   | `organizations.id`                              | Set when Hyperlocalise creates the workspace |
| `organization_membership.id` | `organization_memberships.workos_membership_id` | Unique upstream key                          |
| `user.id`                    | `users.workos_user_id`                          | Unique upstream key                          |

## Access vs cached profile data

| Data                                                    | Source of truth                                       | Used for                                       |
| ------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------- |
| Organization membership (active)                        | WorkOS `organization_membership` with `status=active` | API/app authorization                          |
| Membership role                                         | WorkOS membership role slug (1:1)                     | Capability checks after reconcile/webhook      |
| User email, name, avatar                                | WorkOS user profile (cached in `users`)               | Display and audit only                         |
| Pending invite rows (`workos_membership_id IS NULL`)    | Local workflow state                                  | Member list and picker invitations, not access |
| Replacing sentinel (`workos_membership_id = replacing`) | Local workflow state                                  | In-flight invite replacement, not access       |

Role slugs and the product capability matrix:
[`src/api/auth/LOCALIZATION_ROLES.md`](../../api/auth/LOCALIZATION_ROLES.md).

Provision WorkOS environment roles and capability permissions (idempotent — creates
missing slugs and permission assignments only; never removes or replaces existing
WorkOS role configuration):

```bash
bun run workos:setup
```

Requires [Bun](https://bun.sh) on your `PATH` (the script loads `.env` via `--env-file`).
`pnpm run workos:setup` works the same way.

Requires a real `WORKOS_API_KEY` in `.env` (skips when unset, `test-workos-api-key`, or
contains `placeholder`).

`ApiAuthContext.membership.accessSource` distinguishes these states:

- `workos_authoritative` — grants organization access
- `pending_invite` — local row only, no access
- `replacing_invite` — local in-flight replacement, no access

## Reconciliation

`reconcileWorkosMembershipsForUser` lists active WorkOS memberships for a user, upserts local rows, and revokes local access when WorkOS no longer reports an active membership.

Users without an active WorkOS membership after reconcile are routed to `/auth/onboarding`.

It runs:

1. During session bootstrap (`resolveApiAuthContextFromSession`) before loading active memberships
2. After admin member role updates and removals. `go-svc` `/v1/orgs/{slug}/members` writes the local membership and the matching WorkOS membership or invitation directly.
3. Via WorkOS webhooks for incremental updates (with live membership verification on create and update events)

A person deactivated by their company's directory (SCIM) keeps an `inactive` WorkOS membership, so there is an `organization_membership.updated` event and no deleted one. The webhook reads the status from WorkOS and revokes local access as it does for a deleted membership. If WorkOS can't be read then, the webhook fails so that WorkOS sends the event again.

Admins of Enterprise workspaces set up domains, SSO and directories in **Settings → Sign-in & user sync**, which opens WorkOS's Admin Portal (`apps/go-svc/settings-sign-in.go`). Members come from directories only when directory provisioning is on in the WorkOS dashboard.

`user.created` also sends a one-time getting-started email after the local user
row is synced. `users.onboarding_email_sent_at` is written only after Resend
accepts the send. A Resend idempotency key keyed by user id covers retries
that race the timestamp write. The webhook skips the send when Resend is not
configured. Replies go to `minh@hyperlocalise.com`.

`users.workos_memberships_reconciled_at` records the last successful reconcile. If WorkOS lookup fails and the timestamp is older than five minutes, access is denied instead of trusting stale local membership rows.

## Agent registration

AuthKit Agent Registration is a third credential channel for MCP and `/api/v1`.
Agents discover AuthKit through `/auth.md` (reverse-proxied from the AuthKit
domain in `WORKOS_AUTHKIT_DOMAIN`). After a hosted `service_auth` claim, they
exchange an identity assertion for a JWT. Hyperlocalise verifies the JWT locally
(`iss` = AuthKit issuer, `aud` = client id or public resource URI), maps
`act.sub` and `org_id` to local user/org rows, then applies the same live
membership gate as personal access tokens.

Do not enable anonymous registration. MCP OAuth metadata continues to list
Hyperlocalise as the first authorization server. The public API advertises
AuthKit at `/.well-known/oauth-protected-resource/api/v1`.

Dashboard: Authentication → Agents — service auth on, anonymous off, access
token credentials, trusted permissions matching PAT scopes plus `mcp`. See
[`docs/adr/2026-09-08-workos-agent-registration-design.md`](../../../../docs/adr/2026-09-08-workos-agent-registration-design.md).

## go-svc session access tokens

Human WorkOS session access tokens (the JWT inside an AuthKit session) are a
second credential for go-svc. Verify them against the WorkOS User Management
JWKS (`/sso/jwks/{client_id}`), not AuthKit agent JWKS. Require `sub` to be a
WorkOS user id (`user_...`). Accept `act` only in the impersonation shape
(`act.sub` is the admin's email) and reject `act.sub` values that are user ids,
so agent credentials cannot reach dictionary, team, or CAT routes.
See [`docs/adr/2026-09-20-go-svc-workos-access-token-design.md`](../../../../docs/adr/2026-09-20-go-svc-workos-access-token-design.md).

## Placeholder users

Invited users who have not signed in use `users.workos_user_id` values prefixed with `invited_user_`. They may have pending local membership rows for member management UI, but they never receive `workos_authoritative` access until WorkOS confirms membership and the placeholder id is promoted on `user.created`.
