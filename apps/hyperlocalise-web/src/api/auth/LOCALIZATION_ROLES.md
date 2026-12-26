# WorkOS localization roles and product capabilities

Hyperlocalise mirrors WorkOS organization membership role slugs into
`organization_memberships.role` and derives product capabilities in
`policy.ts`. WorkOS remains authoritative; local rows are a cache updated by
reconcile, webhooks, and member mutations.

## Role slugs (WorkOS ↔ local)

| WorkOS / local slug    | Purpose                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `admin`                | Full workspace control including billing.                                                                                      |
| `localization_manager` | Operate projects, integrations, credentials, teams, and guideline resources; approve reviews and write-back. No billing write. |
| `developer`            | Manage projects and technical jobs (sync, repos); read integrations. No review approval, credentials, members, or billing.     |
| `reviewer`             | Contribute to jobs, run AI actions, push draft translations; approve reviews and write-back. No org administration.            |
| `translator`           | Contribute to assigned jobs, run AI actions, and push draft translations. No approvals, file imports, or org administration.   |
| `member`               | Read workspace, project, team, glossary, memory, dictionary, and job surfaces only.                                            |

Unknown WorkOS slugs map to `null` during reconcile and receive **no**
capabilities (default deny).

## Vendors

A vendor is a person in a vendor team (`teams.is_vendor`): an outside agency's
people, or a freelancer alone. They keep an ordinary role, which decides what
they may do inside a task, but they reach nothing in the workspace except the
open tasks they own. Membership of a vendor team is read where each service
already looks the person up, and refuses them unless a route was opened on
purpose:

- **Web app.** `resolveApiAuthContextFromSession` reads it with the membership
  (`membership.inVendorTeam`) and throws `VendorAccessDeniedError` unless the
  caller passes `allowVendor`. The API middleware passes it only for the routes
  in `VENDOR_API_ROUTES`, and a page only when it opts in (`vendor-access.ts`).
  A route or page added later is closed to vendors without anyone thinking
  about it.
- **go-svc and the public API.** Both confirm a person through
  `internal/publicauth`. `ResolveActorByID`, which every token, agent and
  plugin sign-in goes through, refuses a vendor. go-svc's
  `resolveOrganizationActor` refuses one; `resolveOrganizationActorAllowingVendorIf`
  accepts one only for the handlers opened to vendors (`vendor-access.go`).
- **Lookups that never read the web session** (plugin sign-ins, the Slack and
  email assistants, a Human approval reviewer) refuse a vendor where the member
  is looked up (`lib/workos/vendor-membership.ts`).
- **A vendor is in no other team, and a vendor team holds no projects.**
  Joining a vendor team removes the person from their other teams, a vendor
  cannot join another team, and a vendor team is never a project's team. So
  queries that ask who is on a project's team never find a vendor.
- **The workspace keeps an admin outside vendor teams.** The last-admin rule
  counts only admins outside vendor teams.

Inside an opened route a vendor never goes through the team rule. Their access
is always "an open post-edit or proofread task on a file that I own"
(`task-access.ts`, `vendor-access.go`), limited to that task's file and
languages. The same rule lets any other member whose role works on jobs open a
task they own outside their teams. Design:
[`docs/adr/2026-11-20-vendor-teams-design.md`](../../../../../docs/adr/2026-11-20-vendor-teams-design.md).

Legacy workspaces that only use WorkOS `admin` and `member` continue to work:
`member` stays read-only; `admin` retains full capability.

Run `bun run workos:setup` after pulling schema changes to create any missing
environment roles in your WorkOS project (see `src/lib/workos/IDENTITY.md`).

## Capability map (organization-wide)

Capabilities are checked after the WorkOS access gate via `policy.ts` and route
helpers in `capability-guards.ts`. This table is the org-wide ceiling; team
membership further limits which projects appear in listings.

| Capability                   | admin | localization_manager | developer | reviewer | translator | member |
| ---------------------------- | ----- | -------------------- | --------- | -------- | ---------- | ------ |
| `workspace:read`             | ✓     | ✓                    | ✓         | ✓        | ✓          | ✓      |
| `projects:read`              | ✓     | ✓                    | ✓         | ✓        | ✓          | ✓      |
| `teams:read`                 | ✓     | ✓                    | ✓         | ✓        | ✓          | ✓      |
| `glossaries:read`            | ✓     | ✓                    | ✓         | ✓        | ✓          | ✓      |
| `memories:read`              | ✓     | ✓                    | ✓         | ✓        | ✓          | ✓      |
| `dictionaries:read`          | ✓     | ✓                    | ✓         | ✓        | ✓          | ✓      |
| `jobs:read`                  | ✓     | ✓                    | ✓         | ✓        | ✓          | ✓      |
| `experiments:read`           | ✓     | ✓                    | ✓         | ✓        | ✓          | ✓      |
| `jobs:create`                | ✓     | ✓                    | ✓         | ✓        | ✓          |        |
| `jobs:write`                 | ✓     | ✓                    | ✓         | ✓        | ✓          |        |
| `ai_actions:run`             | ✓     | ✓                    | ✓         | ✓        | ✓          |        |
| `write_back:translation`     | ✓     | ✓                    | ✓         | ✓        | ✓          |        |
| `translations:import`        | ✓     | ✓                    | ✓         | ✓        |            |        |
| `reviews:read`               | ✓     | ✓                    |           | ✓        |            |        |
| `reviews:approve`            | ✓     | ✓                    |           | ✓        |            |        |
| `write_back:approve`         | ✓     | ✓                    |           | ✓        |            |        |
| `agent_write:approve`        | ✓     | ✓                    |           | ✓        |            |        |
| `workspace:update`           | ✓     | ✓                    |           |          |            |        |
| `members:invite`             | ✓     | ✓                    |           |          |            |        |
| `teams:write`                | ✓     | ✓                    |           |          |            |        |
| `projects:create`            | ✓     | ✓                    | ✓         |          |            |        |
| `projects:write`             | ✓     | ✓                    | ✓         |          |            |        |
| `glossaries:write`           | ✓     | ✓                    |           |          |            |        |
| `memories:write`             | ✓     | ✓                    |           |          |            |        |
| `dictionaries:write`         | ✓     | ✓                    |           |          |            |        |
| `memories:review`            | ✓     | ✓                    |           | ✓        |            |        |
| `provider_credentials:read`  | ✓     | ✓                    |           |          |            |        |
| `provider_credentials:write` | ✓     | ✓                    |           |          |            |        |
| `api_keys:read`              | ✓     | ✓                    |           |          |            |        |
| `api_keys:write`             | ✓     | ✓                    |           |          |            |        |
| `integrations:read`          | ✓     | ✓                    | ✓         |          |            |        |
| `integrations:write`         | ✓     | ✓                    |           |          |            |        |
| `experiments:write`          | ✓     | ✓                    | ✓         |          |            |        |
| `billing:read`               | ✓     | ✓                    |           |          |            |        |
| `billing:write`              | ✓     |                      |           |          |            |        |
| `activity_logs:read`         | ✓     | ✓                    |           |          |            |        |

Translators and members cannot manage credentials, members, billing, or
organization-wide settings. Developers can manage projects and technical jobs
and read integrations, but cannot approve reviews, write credentials, or invite
members. Reviewers can approve reviews and write-back but cannot manage
integrations or members, except for connecting their own Linear and Jira
accounts: QA findings and queries are filed there as the person who sends them.
Localization managers share operational administration
with admins except billing write.

`api_keys:read` and `api_keys:write` govern **other members'** personal access
tokens, not the caller's own. Every member creates, lists, and revokes the
tokens they own with nothing beyond an active membership. Granted scopes are
capped by the owner's role, so a `member` token is read-only. `api_keys:read`
adds visibility of every token in the workspace, and `api_keys:write` adds
revoking somebody else's. See
[`docs/adr/2026-08-29-personal-access-token-contract-design.md`](../../../../docs/adr/2026-08-29-personal-access-token-contract-design.md).

Translators do **not** receive `glossaries:write`. They may still create team
glossaries (Hyperlocalise-owned, attached to at least one accessible project)
and add concepts or terms on team glossaries they can access. Org and external
glossaries stay read-only for translators. That exception lives in glossary
route helpers, not in this capability table.

## Scope: organization vs project/team/locale

These roles are **organization-wide** in WorkOS and in `organization_memberships`.
They define the maximum access a user may have anywhere in the workspace.

Finer boundaries are layered separately:

- **Team membership** (`team_memberships.role`: `manager` | `member`) limits
  which projects and resources appear in listings.
- **Project / job / locale assignment** (future) further restricts translators
  to assigned work even when org capabilities would allow broader reads.

`bun run workos:setup` also syncs WorkOS environment permissions (additive) so
role slugs in the WorkOS dashboard mirror the capability slugs below.

Authorization helpers should treat org capabilities as necessary but not
sufficient where resource scope applies.

## Reconciliation from WorkOS

`reconcileWorkosMembershipsForUser` (`workos-membership-reconcile.ts`):

1. Lists active WorkOS memberships for the signed-in user.
2. Reads each membership `role.slug` (or string role).
3. Maps the slug with `workosRoleSlugToMembershipRole`; **skips** memberships
   whose slug is unknown (no authoritative local row is created or updated).
4. Upserts `organization_memberships` with `role`, `workos_membership_id`, and
   linked org/user rows via `syncWorkosIdentity`.
5. Revokes local rows whose `workos_membership_id` is no longer active in WorkOS.

Member invites and role changes call WorkOS first, then reconcile (see
`AUTH_INVARIANTS.md`). Pending rows without a WorkOS membership id never receive
capabilities.

## API helpers

- `getCapabilitiesForRole(role)` — capabilities for a cached membership role.
- `resolveCapabilitiesFromWorkosRoleSlug(slug)` — slug → role → capabilities.
- `hasCapability(role, capability)` — default deny for unknown roles.
- `isOrganizationAdminRole(role)` — `admin` only (last-admin invariant).
- `isWorkspaceOperatorRole(role)` — `integrations:write` (admin or localization_manager).
