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
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, type ComponentProps } from "react";

import { localizeOrgHref } from "@/lib/navigation/localize-org-href";
import { loadPageCode } from "@/lib/navigation/page-code";
import { isReadOnServer } from "@/lib/navigation/read-on-server";

/** How long the pointer or the focus rests on a link before its page is fetched, so that moving across a menu fetches nothing. */
const FETCH_AHEAD_DELAY_MS = 60;

type OrgNavLinkProps = Omit<ComponentProps<typeof Link>, "href"> & {
  href: string;
};

/**
 * Link to an org page. Use it over `next/link` for `/org/...` hrefs: it adds the current locale,
 * which saves the proxy's locale redirect on each click and prefetch, and it fetches the whole page
 * once someone is about to open it. `next/link` alone fetches only up to the page's `loading.tsx`.
 */
export function OrgNavLink({
  href,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  onClick,
  ...props
}: OrgNavLinkProps) {
  const pathname = usePathname();
  const router = useRouter();
  const localizedHref = localizeOrgHref(href, pathname);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const cancel = () => clearTimeout(timer.current);
  const fetchAhead = (delay: number) => {
    cancel();
    if (props.prefetch === false || isReadOnServer(localizedHref)) return;
    timer.current = setTimeout(() => {
      router.prefetch(localizedHref, { kind: "full" });
      loadPageCode(localizedHref);
    }, delay);
  };

  return (
    <Link
      {...props}
      href={localizedHref}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        // A finger is already on its way to a tap.
        fetchAhead(event.pointerType === "touch" ? 0 : FETCH_AHEAD_DELAY_MS);
      }}
      onPointerLeave={(event) => {
        onPointerLeave?.(event);
        cancel();
      }}
      onFocus={(event) => {
        onFocus?.(event);
        if (event.currentTarget.matches(":focus-visible")) fetchAhead(FETCH_AHEAD_DELAY_MS);
      }}
      onBlur={(event) => {
        onBlur?.(event);
        cancel();
      }}
      onClick={(event) => {
        onClick?.(event);
        cancel();
      }}
    />
  );
}
