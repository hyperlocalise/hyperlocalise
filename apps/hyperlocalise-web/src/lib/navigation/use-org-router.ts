"use client";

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
import { usePathname, useRouter } from "next/navigation";
import { startTransition } from "react";

import { navigateThroughLeaveGuard } from "@/lib/navigation/leave-guard";
import { localizeOrgHref } from "@/lib/navigation/localize-org-href";
import { signOutIfLeadsThere } from "@/lib/navigation/sign-out";

type OrgRouterNavigateOptions = {
  replace?: boolean;
  scroll?: boolean;
};

/**
 * Router for moving between org pages. Use it over `useRouter` for `/org/...` hrefs: it adds the
 * current locale, which saves the proxy's locale redirect, and respects the page's leave guard.
 */
export function useOrgRouter() {
  const router = useRouter();
  const pathname = usePathname();

  function navigate(orgHref: string, options?: OrgRouterNavigateOptions) {
    const href = localizeOrgHref(orgHref, pathname);

    // A page with unsaved changes may ask first, and may need its extra history entry replaced.
    navigateThroughLeaveGuard(href, ({ replace }) => {
      if (signOutIfLeadsThere(href)) return;
      startTransition(() => {
        if (options?.replace || replace) {
          router.replace(href, { scroll: options?.scroll });
          return;
        }

        router.push(href, { scroll: options?.scroll });
      });
    });
  }

  return {
    push: (href: string, options?: Omit<OrgRouterNavigateOptions, "replace">) =>
      navigate(href, options),
    replace: (href: string, options?: Omit<OrgRouterNavigateOptions, "replace">) =>
      navigate(href, { ...options, replace: true }),
  };
}
