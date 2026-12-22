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
import { redirect } from "next/navigation";
import { withAuth } from "@/lib/workos/server-auth";

import type { OrganizationCapability } from "@/api/auth/policy";
import { hasCapability } from "@/api/auth/policy";
import {
  VendorAccessDeniedError,
  vendorHomePath,
  workspaceHomePath,
} from "@/api/auth/vendor-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import {
  OrganizationSlugUnresolvableError,
  resolveApiAuthContextFromSession,
  StaleOrganizationSlugError,
} from "@/api/auth/workos-session";
import {
  getStoredActiveOrganizationSlug,
  setStoredActiveOrganizationSlug,
} from "@/lib/workos/active-organization";
import { redirectForMissingOrganizationAccess } from "@/lib/workos/missing-organization-access";

export type AppAuthContext = ApiAuthContext & {
  sessionUser: NonNullable<Awaited<ReturnType<typeof withAuth>>["user"]>;
};

type RequireAppAuthContextOptions = {
  organizationSlug?: string;
  ignoreStoredActiveOrganization?: boolean;
  staleOrganizationRedirectSearch?: string;
  /**
   * Only the pages opened to vendors pass true (`vendor-access.ts`). From any other page a
   * vendor is sent to My jobs.
   */
  allowVendor?: boolean;
};

export async function requireAppAuthContext(
  options: RequireAppAuthContextOptions = {},
): Promise<AppAuthContext> {
  const result = await resolveAppAuthContext(options, false);
  if (!result.auth) {
    return redirectForMissingOrganizationAccess({
      email: result.sessionUser.email,
      workosUserId: result.sessionUser.id,
      emailVerified: result.sessionUser.emailVerified,
    });
  }
  return result.auth;
}

/**
 * For the pages that let someone with no workspace in, the picker (to accept an
 * invitation) and Create workspace: `auth` is null instead of a redirect, which would send
 * them straight back to these pages.
 */
export async function getAppAuthContextAllowingNoWorkspace(
  options: Omit<RequireAppAuthContextOptions, "organizationSlug"> = {},
) {
  // These pages are about the person, not a workspace, so a vendor may use them.
  return resolveAppAuthContext({ ...options, allowVendor: true }, true);
}

/**
 * Opens the workspace remembered in the cookie. Its slug may have changed since, which the
 * person did not ask for by link, so the session's workspace, or their only one, opens instead.
 */
async function resolveStoredOrganization(
  session: Awaited<ReturnType<typeof withAuth>>,
  allowVendor?: boolean,
) {
  const organizationSlug = (await getStoredActiveOrganizationSlug()) ?? undefined;
  try {
    return await resolveApiAuthContextFromSession({ organizationSlug, session, allowVendor });
  } catch (error) {
    if (!(error instanceof OrganizationSlugUnresolvableError)) {
      throw error;
    }

    const auth = await resolveApiAuthContextFromSession({ session, allowVendor });
    const isCertain =
      auth?.organizations.length === 1 ||
      auth?.activeOrganization.workosOrganizationId === session.organizationId;
    if (!isCertain) {
      throw error;
    }
    return auth;
  }
}

async function resolveAppAuthContext(
  options: RequireAppAuthContextOptions,
  allowNoWorkspace: boolean,
): Promise<{ sessionUser: AppAuthContext["sessionUser"]; auth: AppAuthContext | null }> {
  const session = await withAuth({ ensureSignedIn: true });

  if (!session.user) {
    redirect("/auth/sign-in");
  }

  const sessionUser = session.user;

  let auth: ApiAuthContext | null;
  try {
    auth =
      options.organizationSlug || options.ignoreStoredActiveOrganization
        ? await resolveApiAuthContextFromSession({
            organizationSlug: options.organizationSlug,
            session,
            allowVendor: options.allowVendor,
          })
        : await resolveStoredOrganization(session, options.allowVendor);
  } catch (error) {
    if (error instanceof StaleOrganizationSlugError) {
      try {
        await setStoredActiveOrganizationSlug(error.currentSlug);
      } catch {
        // Next.js throws when a cookie is set while a page renders. The redirect names the
        // workspace, so it works without the cookie.
      }
      redirect(
        `${workspaceHomePath(error.currentSlug, error.inVendorTeam)}${options.staleOrganizationRedirectSearch ?? ""}`,
      );
    }

    // An old slug, or a workspace the person is not in. The picker also lists their invitations.
    if (error instanceof OrganizationSlugUnresolvableError) {
      redirect("/auth/select-organization");
    }

    if (error instanceof VendorAccessDeniedError) {
      if (!error.organizationSlug) {
        redirect("/auth/access-denied?reason=missing-org-slug");
      }
      redirect(vendorHomePath(error.organizationSlug));
    }

    if (error instanceof Error && error.message === "archived_organization_access") {
      redirect("/auth/access-denied?reason=workspace-archived");
    }

    if (error instanceof Error && error.message === "organization_access_denied") {
      if (allowNoWorkspace) {
        return { sessionUser, auth: null };
      }
      return redirectForMissingOrganizationAccess({
        email: sessionUser.email,
        workosUserId: sessionUser.id,
        emailVerified: sessionUser.emailVerified,
      });
    }

    if (error instanceof Error && error.message === "workos_membership_lookup_failed") {
      redirect("/auth/access-denied?reason=workos-membership-lookup-failed");
    }

    throw error;
  }

  if (!auth) {
    return { sessionUser, auth: null };
  }

  return {
    sessionUser,
    auth: {
      ...auth,
      sessionUser,
    } satisfies AppAuthContext,
  };
}

export async function requireAppCapability(
  capability: OrganizationCapability,
  options: RequireAppAuthContextOptions = {},
) {
  const auth = await requireAppAuthContext(options);

  if (!hasCapability(auth.membership.role, capability)) {
    redirect("/auth/access-denied?reason=insufficient-permissions");
  }

  return auth;
}

export async function getDefaultOrganizationDashboardPath(
  options: RequireAppAuthContextOptions = {},
) {
  const auth = await requireAppAuthContext(options);
  const organizationSlug = auth.activeOrganization.slug;

  if (!organizationSlug) {
    redirect("/auth/access-denied?reason=missing-org-slug");
  }

  return `/org/${organizationSlug}/dashboard`;
}
