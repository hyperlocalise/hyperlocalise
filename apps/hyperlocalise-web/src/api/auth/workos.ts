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
import { createMiddleware } from "hono/factory";
import { matchedRoutes } from "hono/route";
import type { EvlogVariables } from "evlog/hono";

import { apiErrorResponse, forbiddenResponse, unauthorizedResponse } from "@/api/response.schema";
import { type OrganizationCapability } from "@/api/auth/policy";
import {
  isVendorApiRoute,
  VendorAccessDeniedError,
  workspaceHomePath,
} from "@/api/auth/vendor-access";
import type { OrganizationMembershipRole, TeamMembershipRole } from "@/lib/database/types";
import type { OrganizationMembershipAccessSource } from "@/lib/workos/membership-access";
import {
  resolveApiAuthContextFromSession,
  OrganizationSlugUnresolvableError,
  StaleOrganizationSlugError,
} from "@/api/auth/workos-session";

export type WorkosUserIdentity = {
  workosUserId: string;
  email: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string;
};

export type WorkosOrganizationIdentity = {
  workosOrganizationId: string;
  name: string;
  slug?: string;
};

export type WorkosMembershipIdentity = {
  workosMembershipId?: string;
  role: OrganizationMembershipRole;
};

export type WorkosAuthIdentity = {
  user: WorkosUserIdentity;
  organization: WorkosOrganizationIdentity;
  membership: WorkosMembershipIdentity;
};

export type ApiAuthContext = {
  user: {
    workosUserId: string;
    localUserId: string;
    email: string;
  };
  organizations: Array<{
    workosOrganizationId: string;
    localOrganizationId: string;
    name: string;
    slug?: string | null;
    membership: {
      workosMembershipId?: string | null;
      role: OrganizationMembershipRole;
      accessSource: OrganizationMembershipAccessSource;
    };
  }>;
  organization: {
    workosOrganizationId: string;
    localOrganizationId: string;
    name: string;
    slug?: string | null;
    membership: {
      workosMembershipId?: string | null;
      role: OrganizationMembershipRole;
      accessSource: OrganizationMembershipAccessSource;
    };
  };
  activeOrganization: {
    workosOrganizationId: string;
    localOrganizationId: string;
    name: string;
    slug?: string | null;
    membership: {
      workosMembershipId?: string | null;
      role: OrganizationMembershipRole;
      accessSource: OrganizationMembershipAccessSource;
    };
  };
  membership: {
    workosMembershipId?: string | null;
    role: OrganizationMembershipRole;
    accessSource: OrganizationMembershipAccessSource;
    /**
     * In a vendor team of the workspace: reaches only the open tasks they own
     * (`vendor-access.ts`). Set from the web session; other ways in refuse vendors themselves.
     */
    inVendorTeam?: boolean;
  };
  activeTeam: {
    id: string;
    slug: string;
    name: string;
    role: TeamMembershipRole;
  } | null;
  capabilities: OrganizationCapability[];
  /**
   * What this context reads goes to a model: an agent of ours, or an MCP client. The access rules
   * then leave out projects with AI off (`team-access.ts`), whoever the person is.
   */
  readsForAi?: true;
};

export { enrichAuthContextWithCapabilities } from "@/api/auth/policy";

export type AuthVariables = EvlogVariables["Variables"] & {
  auth: ApiAuthContext;
};

export function createWorkosAuthMiddleware() {
  return createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    try {
      const requestUrl = new URL(c.req.url);
      const organizationSlug =
        c.req.param("organizationSlug") ||
        c.req.header("x-hyperlocalise-organization-slug") ||
        requestUrl.searchParams.get("organizationSlug") ||
        undefined;
      const teamSlug =
        c.req.header("x-hyperlocalise-team-slug") ||
        requestUrl.searchParams.get("teamSlug") ||
        undefined;

      c.get("log").set({
        auth: { organizationSlug, teamSlug },
      });

      if (!c.req.raw.headers.has("cookie")) {
        throw new Error("missing_auth_context");
      }

      // The routes that can handle the request: every match that is not a middleware. Hono runs
      // them in the order they were registered, so a vendor is let in only when all of them are
      // vendor routes; a closed route that also matched the path could otherwise answer first.
      const handlerRoutes = matchedRoutes(c).filter((route) => route.method !== "ALL");
      const allowVendor =
        handlerRoutes.length > 0 &&
        handlerRoutes.every((route) => isVendorApiRoute(route.method, route.path));
      const authFromSession = await resolveApiAuthContextFromSession({
        cookie: c.req.header("cookie"),
        organizationSlug,
        teamSlug,
        allowVendor,
      });
      if (!authFromSession) {
        if (organizationSlug) {
          throw new Error("organization_access_denied");
        }

        throw new Error("missing_auth_context");
      }

      c.set("auth", authFromSession);
      c.get("log").set({
        auth: {
          organizationSlug,
          teamSlug,
          localUserId: authFromSession.user.localUserId,
          localOrganizationId: authFromSession.organization.localOrganizationId,
          activeTeamId: authFromSession.activeTeam?.id,
        },
      });
    } catch (error) {
      if (error instanceof StaleOrganizationSlugError) {
        return apiErrorResponse(
          c,
          403,
          "stale_organization_slug",
          "Workspace is archived; use another workspace",
          {
            requestedSlug: error.requestedSlug,
            currentSlug: error.currentSlug,
            redirectTo: workspaceHomePath(error.currentSlug, error.inVendorTeam),
          },
        );
      }

      if (error instanceof OrganizationSlugUnresolvableError) {
        return forbiddenResponse(
          c,
          "organization_slug_unresolvable",
          "Organization slug is unavailable; choose another workspace",
        );
      }

      if (error instanceof VendorAccessDeniedError) {
        return forbiddenResponse(c, "forbidden", "Insufficient permissions");
      }

      const message = error instanceof Error ? error.message : "unauthorized";

      if (message === "missing_auth_context") {
        return unauthorizedResponse(c, "unauthorized", "Authentication required");
      }

      if (message === "archived_organization_access") {
        return forbiddenResponse(c, "workspace_archived", "This workspace has been archived");
      }

      if (message === "organization_access_denied") {
        return forbiddenResponse(c, "organization_access_denied", "Organization access denied");
      }

      if (message === "workos_membership_lookup_failed") {
        return forbiddenResponse(
          c,
          "workos_membership_lookup_failed",
          "Organization membership could not be verified",
        );
      }

      // Re-throw genuinely unexpected errors so the centralized onError
      // handler can log them and return a safe generic response.
      throw error;
    }

    await next();
  });
}

export const workosAuthMiddleware = createWorkosAuthMiddleware();
