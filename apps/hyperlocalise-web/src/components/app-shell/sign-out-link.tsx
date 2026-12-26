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
import { useIntl } from "react-intl";

import { clearSavedRowsForSignOut } from "@/lib/harmonia/saved-rows";
import { SIGN_OUT_HREF, signOut } from "@/lib/navigation/sign-out";

import { signOutLinkMessages } from "./sign-out-link.messages";

/** Signs out, after dropping the project content this browser saved for live editing. */
export function SignOutLink({ onClick, ...props }: Omit<ComponentProps<typeof Link>, "href">) {
  const intl = useIntl();
  return (
    <Link
      {...props}
      href={SIGN_OUT_HREF}
      prefetch={false}
      onClick={(event) => {
        onClick?.(event);
        // A click that signs out in a new tab leaves this page, and its unsaved text, as it is.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          void clearSavedRowsForSignOut();
          return;
        }
        event.preventDefault();
        // The browser's own question, as when any page with unsaved work is left. The menu this link
        // sits in has closed by now, and would take a dialog of ours with it.
        // oxlint-disable-next-line eslint/no-alert
        void signOut(() => window.confirm(intl.formatMessage(signOutLinkMessages.confirmUnsaved)));
      }}
    />
  );
}
