# Organization access invariants

These contracts protect enterprise identity. Regression coverage lives in
`identity-access-regression.test.ts`. Extend this list when adding roles, teams,
or collaboration features — do not weaken an invariant without an explicit
security review.

See also [`src/lib/workos/IDENTITY.md`](../../lib/workos/IDENTITY.md) for the
full WorkOS identity model.

## Access gate (session bootstrap)

1. **WorkOS is authoritative.** Session and API access require a local
   membership row with a real, non-`replacing` `workos_membership_id` that
   WorkOS still reports as active after reconcile.
2. **Local membership alone never grants access.** A row in
   `organization_memberships` without WorkOS confirmation (pending invite,
   replacing sentinel, or stale authoritative id) must not appear in
   `resolveApiAuthContextFromSession` results.
3. **Pending invites never grant access.** `workos_membership_id IS NULL` is
   member-list UI state only (`accessSource: pending_invite`).
4. **Replacing sentinel never grants access.** `workos_membership_id = replacing`
   blocks access while an invite replacement is in flight
   (`accessSource: replacing_invite`).
5. **Placeholder users never bootstrap access.** Users with
   `workos_user_id` prefixed `invited_user_` skip WorkOS membership reconcile
   and cannot receive `workos_authoritative` session context.
6. **Reconcile runs before membership load.** Every
   `resolveApiAuthContextFromSession` call reconciles (subject to TTL) before
   querying active memberships. Layouts and the page of one server render share
   that result (React `cache`); it never outlives the render, and API routes
   do not share it.
7. **Fail closed on stale WorkOS.** If membership lookup fails and
   `users.workos_memberships_reconciled_at` is older than five minutes, deny
   with `workos_membership_lookup_failed`.
8. **Removed WorkOS members lose access on reconcile.** Local authoritative
   memberships absent from WorkOS active membership listing are revoked during
   reconcile (and via webhooks).

## Route authorization

9. **WorkOS session cookie is the primary API auth channel for org routes.**
   Forged `x-hyperlocalise-auth` headers or other client-supplied identity must
   not bypass `workosAuthMiddleware`.
   9a. **Figma plugin clients use workspace connection credentials.** Protected
   `/api/integrations/figma/*` routes authenticate through
   `figmaConnectionAuthMiddleware` with `X-Hyperlocalise-Connection-Token`
   (localhost development) or `X-Hyperlocalise-Access-Token` (OAuth PKCE from
   `/api/oauth/figma/*`). Each connection stores the backing personal access
   token; effective access is that PAT's scopes ∩ the owner's current
   membership, role, team access, and capabilities. Do not accept WorkOS
   sealed sessions, `x-api-key`, `X-Hyperlocalise-Figma-Session`, or
   `Authorization: Bearer` as Figma integration auth. Do not mint a
   Figma-specific identity token.
   9b. **WorkOS agent JWTs are an explicit alternate channel for MCP and
   `/api/v1` only.** Agents register through AuthKit (`service_auth`), complete
   the hosted claim ceremony, and present a short-lived access token as
   `Authorization: Bearer`. The JWT must carry `act.sub` (claimed user) and
   `org_id`. Access is the token `scope` ∩ the claimed user's live WorkOS
   membership, role, team access, and capabilities. Tokens without a claim,
   unknown users/orgs, and unauthoritative memberships fail closed. Do not
   accept these JWTs on Figma or org-scoped session routes.
   Keep first-party MCP OAuth (`hl_mcp_*`) and
   PATs (`x-api-key`) as separate channels.
10. **Org slug must match an active membership.** Requested
    `organizationSlug` must resolve to a membership returned after the access
    gate; otherwise return `organization_access_denied` or picker/unresolvable
    errors — never silently fall back to another org.
11. **Archived organizations are excluded.** Only organizations with
    `lifecycle_status = active` participate in session membership queries.

## Member management mutations

12. **Mutations sync to WorkOS before granting new access.** Invites, role
    changes, and removals call WorkOS first; local changes roll back when WorkOS
    rejects the operation.
13. **Admin mutations cannot create WorkOS-denied access.** Pending local rows
    and placeholder users remain non-authoritative until WorkOS confirms
    membership; admin PATCH/POST must not set a real `workos_membership_id`
    without a corresponding WorkOS membership.
14. **At least one admin required.** Admin demotion/removal is blocked when
    the locked admin count would drop below one.

## Capability layer (`policy.ts`)

16. **Capabilities derive from reconciled role only.** `hasCapability` runs
    after the access gate; roles on pending or revoked rows must never reach
    capability checks.
17. **Member role is read-only for admin capabilities.** Members receive
    baseline read capabilities only; `members:invite` and other admin writes
    require admin roles.
18. **Unknown WorkOS role slugs default deny.** Unrecognized slugs do not map to
    a membership role, are skipped during reconcile/webhook sync, and resolve to
    no capabilities. See [`LOCALIZATION_ROLES.md`](./LOCALIZATION_ROLES.md).

## Vendors (`vendor-access.ts`)

A vendor is a person in a vendor team (`teams.is_vendor`), whatever their
role, and may reach only the open tasks they own. Regression coverage lives in
`vendor-access.test.ts`, `vendor-session.test.ts`, `vendor-task-routes.test.ts`,
and go-svc `vendor-access_test.go`.

18a. **Closed by default.** A session whose person is in a vendor team of the
active workspace is refused by `resolveApiAuthContextFromSession` unless the
caller passes `allowVendor`. Only routes in `VENDOR_API_ROUTES` and pages that
opt in do. go-svc refuses them in `resolveOrganizationActor` the same way.
18b. **A route opened to vendors limits them itself.** Passing `allowVendor`
only lets the request in. The handler must hold a vendor to an open task
they own, and to that task's file and languages.
18c. **Never the team rule, and in no other team.** `getVisibleTeamIds`
returns nothing for a vendor. Joining a vendor team removes the person from
their other teams, a vendor cannot join another team, and a vendor team holds
no projects.
18d. **No tokens, agents, MCP or plugins.** `resolveApiKeyTeamAccessContext`,
the MCP session check and `publicauth.ResolveActorByID` fail closed for a
vendor; a credential made before the person joined a vendor team works again
once they leave it. Code that looks a member up without the web session must
add `membershipIsNotVendor` (`lib/workos/vendor-membership.ts`).
18e. **An admin outside vendor teams.** The last-admin rule counts only admins
outside vendor teams, and refuses adding the last such admin to one.

## Personal access tokens (`api-key.ts`)

PATs reuse `organization_api_keys`. They act as the owner, never as a snapshot
of the owner's role at creation. Regression coverage lives in
`api-key.test.ts` and the public `/api/v1` route tests.

19. **Live membership, not stored scopes.** Every authenticated request resolves
    the owner's current organization membership, role, team access, and
    capabilities through `resolveApiKeyTeamAccessContext`. Fail closed when
    that access cannot be established.
20. **Intersection only.** Effective access is token scopes ∩ the owner's
    current capabilities. A role downgrade takes effect on the next request.
    `api_keys:write` is a session management permission; it is not a token
    scope and never grants broader runtime access.
21. **Same 401 for unknown, revoked, and ownerless tokens.** Do not leak
    whether a presented secret hashes to a stored row.
22. **Archived organizations and unresolvable memberships fail closed.**
    Archived orgs answer `403 workspace_archived`. Missing users, inactive or
    non-authoritative memberships, and stale WorkOS lookups answer 403
    `forbidden`. Fresh reconcile fallback stays allowed inside the TTL.
23. **Membership removal revokes the owner's tokens.**
    `revokeOrganizationMembershipAccess` sets `revoked_at` on every unrevoked
    PAT and Figma/Canva plugin OAuth token owned by that user in that
    organization, in the same transaction as membership deletion. go-svc
    `DELETE /members` must revoke the same plugin token tables. If the
    membership row is already gone, resolve the target from WorkOS org+user.
24. **`lastUsedAt` is non-blocking telemetry.** Write it only after
    authentication succeeds. Never fail the request if the write fails.

## Future extension points

When adding team-scoped roles or external contributor access:

- Keep the access gate in `workos-session.ts` — team policy in `team-access.ts`
  runs only after WorkOS-authoritative membership is established.
- Never treat local-only membership as sufficient for org or team resource
  access.
- Add a regression test in `identity-access-regression.test.ts` for each new
  access path.
