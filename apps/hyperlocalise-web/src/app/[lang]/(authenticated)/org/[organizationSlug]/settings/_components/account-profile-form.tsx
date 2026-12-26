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
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { AccountDetails } from "@/packages/workspace/setting-preferences/account-details";

/** Saves the name of the signed-in person. */
export function AccountProfileForm(profile: {
  email: string;
  firstName: string;
  lastName: string;
}) {
  const { client } = useGoSvcClient();

  return (
    <AccountDetails
      {...profile}
      onSave={async (name) => {
        const saved = await withGoSvcErrorReason(client.account.updateProfile(name));
        return { firstName: saved.firstName ?? "", lastName: saved.lastName ?? "" };
      }}
    />
  );
}
