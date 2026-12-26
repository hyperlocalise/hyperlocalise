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
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useIntl, type IntlShape } from "react-intl";
import { useMutation } from "@tanstack/react-query";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { storeActiveOrganizationSlugAction } from "./workspace-settings-actions";
import { WorkspaceSettingsFormView } from "@/packages/workspace/editing-workspace/workspace-settings-form-view";
import { workspaceSettingsFormMessages } from "@/packages/workspace/editing-workspace/workspace-settings-form.messages";

/** Whether go-svc refused this field: `details.issues` names each refused field in its path. */
function isRefusedField(details: unknown, field: "name" | "slug") {
  const issues = (details as { issues?: Array<{ path?: unknown[] }> } | undefined)?.issues;
  return Array.isArray(issues) && issues.some((issue) => issue.path?.[0] === field);
}

/** go-svc answers every refused name or slug with the same message, so say here what to change. */
function updateErrorMessage(error: unknown, intl: IntlShape) {
  if (error instanceof GoSvcClientError && error.code === "invalid_workspace_payload") {
    if (isRefusedField(error.details, "name")) {
      return intl.formatMessage(workspaceSettingsFormMessages.nameInvalid);
    }
    if (isRefusedField(error.details, "slug")) {
      return intl.formatMessage(workspaceSettingsFormMessages.slugInvalid);
    }
  }
  return goSvcErrorMessage(error, intl.formatMessage(workspaceSettingsFormMessages.updateFailed));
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
  const done = useDoneMark();
  const failure = useFailureNotice();
  const router = useRouter();
  const { client } = useGoSvcClient();
  const [name, setName] = useState(organizationName);
  const [slug, setSlug] = useState(organizationSlug);
  const [editing, setEditing] = useState<"name" | "slug" | null>(null);

  const updateWorkspace = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const trimmedName = name.trim();
      const trimmedSlug = slug.trim().toLowerCase();
      return client.workspace.update(organizationSlug, { name: trimmedName, slug: trimmedSlug });
    },
    onSuccess: (data) => {
      done.show(intl.formatMessage(doneMarkMessages.saved), editing ?? undefined);
      const nextSlug = data.workspace.slug ?? organizationSlug;
      // Not the answer's `redirectTo`, which is the Account page: this form is on General.
      router.replace(`/org/${nextSlug}/settings`);
      router.refresh();
      // After the navigation: a server action that sets a cookie can render the open page again,
      // and the page at the old slug would send the person to the workspace picker.
      storeActiveOrganizationSlugAction(nextSlug).catch(() => {
        // The new address still opens; app-auth copes with an old slug in the cookie.
      });
      setEditing(null);
      setName(data.workspace.name);
      setSlug(nextSlug);
    },
    onError: (error) => {
      failure.show(
        intl.formatMessage(workspaceSettingsFormMessages.updateFailed),
        updateErrorMessage(error, intl),
      );
    },
  });

  const hasChanges =
    name.trim() !== organizationName || slug.trim().toLowerCase() !== organizationSlug;

  function cancelEdit() {
    setName(organizationName);
    setSlug(organizationSlug);
    setEditing(null);
    failure.clear();
  }

  return (
    <WorkspaceSettingsFormView
      canUpdateWorkspace={canUpdateWorkspace}
      name={name}
      slug={slug}
      editing={editing}
      isPending={updateWorkspace.isPending}
      hasChanges={hasChanges}
      done={done}
      failure={failure.notice}
      onEdit={setEditing}
      onCancel={cancelEdit}
      onSave={() => updateWorkspace.mutate()}
      onNameChange={setName}
      onSlugChange={setSlug}
    />
  );
}
