/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
/**
 * A vendor is a person in a vendor team of the workspace (`teams.is_vendor`): an outside
 * agency's people, or a freelancer alone. Whatever their role, they reach nothing in the
 * workspace but the open tasks they own. Every signed-in request and page goes through
 * `resolveApiAuthContextFromSession`, which refuses a vendor unless the caller passes
 * `allowVendor`. Only the routes listed here and the pages that opt in do, and each of them then
 * limits a vendor to their own open tasks (`lib/projects/jobs/task-access.ts`), or for a
 * vendor team's manager to the tasks given to that team (`lib/projects/jobs/team-task.ts`).
 *
 * The Go service keeps the same rule in `apps/go-svc/vendor-access.go`.
 */
export function isInVendorTeam(auth: { membership: { inVendorTeam?: boolean } }) {
  return auth.membership.inVendorTeam === true;
}

/** Thrown where a vendor reaches a route or page that was not opened to vendors. */
export class VendorAccessDeniedError extends Error {
  constructor(readonly organizationSlug: string | null) {
    super("vendor_access_denied");
  }
}

/**
 * The refusal itself. `resolveApiAuthContextFromSession` calls it for every signed-in request
 * and page; tests that stand in for that function call it too, so they refuse as it does.
 */
export function refuseVendorUnlessAllowed(
  auth: { membership: { inVendorTeam?: boolean }; activeOrganization: { slug?: string | null } },
  allowVendor: boolean | undefined,
) {
  if (isInVendorTeam(auth) && !allowVendor) {
    throw new VendorAccessDeniedError(auth.activeOrganization.slug ?? null);
  }
}

/** Where a vendor is sent from a page that stays closed. */
export function vendorHomePath(organizationSlug: string) {
  return `/org/${organizationSlug}/my-jobs`;
}

/** Where a vendor team's manager runs their own people. */
export function vendorTeamPath(organizationSlug: string) {
  return `/org/${organizationSlug}/my-team`;
}

/** Dashboard for everyone else; My jobs for a vendor, including after a workspace rename. */
export function workspaceHomePath(organizationSlug: string, inVendorTeam = false) {
  return inVendorTeam ? vendorHomePath(organizationSlug) : `/org/${organizationSlug}/dashboard`;
}

/**
 * The API routes a vendor may call, as `METHOD route-pattern`. A route that is not listed
 * refuses a vendor before its handler runs, so a route added later is closed without anyone
 * thinking about it.
 */
export const VENDOR_API_ROUTES: ReadonlySet<string> = new Set([
  // A vendor team's manager hands a task of the team to a person in it, or back to the team.
  "POST /api/orgs/:organizationSlug/jobs/:jobId/hand-out",
  // Claim a task given to a group the vendor is in, and give back a task they claimed.
  "POST /api/orgs/:organizationSlug/jobs/:jobId/claim",
  "POST /api/orgs/:organizationSlug/jobs/:jobId/release",
  // Mark done, on an open task the vendor owns.
  "POST /api/orgs/:organizationSlug/jobs/:jobId/mark-done",
  // The editor's memory and glossary lookup, for the languages of an open task they own.
  "POST /api/orgs/:organizationSlug/projects/:projectId/files/detail/cat/concordance",
  // The editor's AI suggestion, for a string of an open task they own, if their role runs AI.
  "POST /api/orgs/:organizationSlug/projects/:projectId/files/detail/cat/recommendation",
  // The file of an open task they own: as uploaded, and its translation in a task language.
  "GET /api/orgs/:organizationSlug/projects/:projectId/assets/:fileId",
  "GET /api/orgs/:organizationSlug/projects/:projectId/files/translations/download",
]);

export function isVendorApiRoute(method: string, routePattern: string | undefined) {
  return (
    routePattern !== undefined && VENDOR_API_ROUTES.has(`${method.toUpperCase()} ${routePattern}`)
  );
}

/**
 * The pages a vendor may open: My jobs, a task's page, the editor opened from a task, and for a
 * vendor team's manager My team. Each of them also passes `allowVendor` when it loads on the
 * server and limits a vendor to their own tasks or team. The path may carry a language prefix.
 */
const VENDOR_PAGE_PATHS = [
  /^(?:\/[A-Za-z-]+)?\/org\/[^/]+\/(?:my-jobs|my-work|my-team)\/?$/,
  /^(?:\/[A-Za-z-]+)?\/org\/[^/]+\/projects\/[^/]+\/jobs\/[^/]+(?:\/strings)?\/?$/,
];

export function isVendorPagePath(pathname: string | null | undefined) {
  return Boolean(pathname) && VENDOR_PAGE_PATHS.some((pattern) => pattern.test(pathname!));
}
