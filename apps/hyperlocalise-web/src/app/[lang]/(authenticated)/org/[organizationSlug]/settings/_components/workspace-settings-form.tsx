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
import { useRouter } from "next/navigation";
import { useIntl, type IntlShape } from "react-intl";

import { useTextSetting } from "@/components/settings/use-text-setting";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { useUnsavedChangesLeaveGuard } from "../../_components/unsaved-changes-leave-guard";
import { storeActiveOrganizationSlugAction } from "./workspace-settings-actions";
import { WorkspaceSettingsFormView } from "@/packages/workspace/editing-workspace/workspace-settings-form-view";
import { workspaceSettingsFormMessages } from "@/packages/workspace/editing-workspace/workspace-settings-form.messages";

/** Whether go-svc refused this field: `details.issues` names each refused field in its path. */
function isRefusedField(details: unknown, field: "name" | "slug") {
  const issues = (details as { issues?: Array<{ path?: unknown[] }> } | undefined)?.issues;
  return Array.isArray(issues) && issues.some((issue) => issue.path?.[0] === field);
}

/** go-svc answers every refused name or slug with the same message, so say here what to enter. */
function refusedText(error: unknown, intl: IntlShape) {
  const cause = error instanceof Error && error.cause ? error.cause : error;
  if (!(cause instanceof GoSvcClientError)) return null;
  if (cause.code === "workspace_slug_conflict") return cause.message;
  if (cause.code !== "invalid_workspace_payload") return null;
  if (isRefusedField(cause.details, "name")) {
    return intl.formatMessage(workspaceSettingsFormMessages.nameInvalid);
  }
  if (isRefusedField(cause.details, "slug")) {
    return intl.formatMessage(workspaceSettingsFormMessages.slugInvalid);
  }
  return null;
}

export function WorkspaceSettingsForm({
  canUpdateWorkspace,
  organizationName,
  organizationSlug,
}: {
  canUpdateWorkspace: boolean;
  organizationName: string;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const router = useRouter();
  const { client } = useGoSvcClient();
  const failed = intl.formatMessage(workspaceSettingsFormMessages.updateFailed);
  const refusal = (error: unknown) => refusedText(error, intl);

  const name = useTextSetting({
    saved: organizationName,
    check: (value) => (value ? null : intl.formatMessage(workspaceSettingsFormMessages.nameEmpty)),
    onSave: (value) => save({ name: value }),
    failed,
    refusal,
  });
  const slug = useTextSetting({
    saved: organizationSlug,
    clean: (value) => value.trim().toLowerCase(),
    check: (value) => (value ? null : intl.formatMessage(workspaceSettingsFormMessages.slugEmpty)),
    onSave: async (value) => {
      // The page opens again at the new address, which would lose the name that is being typed.
      if (name.isDirty) {
        throw new Error(intl.formatMessage(workspaceSettingsFormMessages.saveNameFirst));
      }
      await save({ slug: value });
    },
    failed,
    refusal,
  });
  const isSaving = name.isSaving || slug.isSaving;
  // Off while it saves: a new slug opens the page at its new address, which must not ask.
  const { leaveGuardDialog } = useUnsavedChangesLeaveGuard(
    (name.isDirty || slug.isDirty) && !isSaving,
  );

  async function save(input: { name?: string; slug?: string }) {
    const data = await withGoSvcErrorReason(client.workspace.update(organizationSlug, input));
    const nextSlug = data.workspace.slug ?? organizationSlug;
    // Not the answer's `redirectTo`, which is the Account page: this form is on General.
    router.replace(`/org/${nextSlug}/settings`);
    router.refresh();
    // After the navigation: a server action that sets a cookie can render the open page again,
    // and the page at the old slug would send the person to the workspace picker.
    storeActiveOrganizationSlugAction(nextSlug).catch(() => {
      // The new address still opens; app-auth copes with an old slug in the cookie.
    });
  }

  return (
    <>
      <WorkspaceSettingsFormView canUpdateWorkspace={canUpdateWorkspace} name={name} slug={slug} />
      {leaveGuardDialog}
    </>
  );
}
