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
import type { ComponentProps } from "react";

import { clearSavedRowsForSignOut } from "@/lib/harmonia/saved-rows";

const SIGN_OUT_HREF = "/auth/sign-out?returnTo=/";

/** Signs out, after dropping the project content this browser saved for live editing. */
export function SignOutLink({ onClick, ...props }: Omit<ComponentProps<typeof Link>, "href">) {
  return (
    <Link
      {...props}
      href={SIGN_OUT_HREF}
      prefetch={false}
      onClick={(event) => {
        onClick?.(event);
        const cleared = clearSavedRowsForSignOut();
        // A click that opens a new tab leaves this page as it is.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        void cleared.then(() => window.location.assign(SIGN_OUT_HREF));
      }}
    />
  );
}
