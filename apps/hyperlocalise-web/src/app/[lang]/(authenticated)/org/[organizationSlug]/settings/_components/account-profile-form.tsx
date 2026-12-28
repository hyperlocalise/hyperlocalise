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
import { useRef, useState } from "react";
import { useIntl } from "react-intl";

import { useTextSetting } from "@/components/settings/use-text-setting";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { AccountDetails } from "@/packages/workspace/setting-preferences/account-details";
import { accountProfileFormMessages as messages } from "@/packages/workspace/setting-preferences/account-details.messages";

import { useUnsavedChangesLeaveGuard } from "../../_components/unsaved-changes-leave-guard";

/** Saves the name of the signed-in person. */
export function AccountProfileForm(profile: {
  email: string;
  firstName: string;
  lastName: string;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const failed = intl.formatMessage(messages.saveError);

  const [saved, setSaved] = useState({
    firstName: profile.firstName,
    lastName: profile.lastName,
  });

  // One request holds both parts, so each save sends the other one as it was last saved. It waits
  // for a save that is still going, or it would put the old text of the other part back.
  const lastSaved = useRef(saved);
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());
  function save(part: Partial<typeof saved>) {
    const saving = lastSave.current.then(async () => {
      const next = { ...lastSaved.current, ...part };
      await withGoSvcErrorReason(client.account.updateProfile(next));
      lastSaved.current = next;
      setSaved(next);
    });
    lastSave.current = saving.catch(() => undefined);
    return saving;
  }

  const firstName = useTextSetting({
    saved: saved.firstName,
    check: (value) => (value ? null : intl.formatMessage(messages.firstNameRequired)),
    onSave: (value) => save({ firstName: value }),
    failed,
  });
  const lastName = useTextSetting({
    saved: saved.lastName,
    onSave: (value) => save({ lastName: value }),
    failed,
  });
  const { leaveGuardDialog } = useUnsavedChangesLeaveGuard(firstName.isDirty || lastName.isDirty);

  return (
    <>
      <AccountDetails email={profile.email} firstName={firstName} lastName={lastName} />
      {leaveGuardDialog}
    </>
  );
}
