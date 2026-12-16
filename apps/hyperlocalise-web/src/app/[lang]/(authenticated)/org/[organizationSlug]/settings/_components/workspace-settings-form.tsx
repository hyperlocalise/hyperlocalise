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
import { useIntl } from "react-intl";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { storeActiveOrganizationSlugAction } from "./workspace-settings-actions";
import { WorkspaceSettingsFormView } from "./workspace-settings-form-view";
import { workspaceSettingsFormMessages } from "./workspace-settings-form.messages";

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
  const [name, setName] = useState(organizationName);
  const [slug, setSlug] = useState(organizationSlug);
  const [editing, setEditing] = useState<"name" | "slug" | null>(null);

  const updateWorkspace = useMutation({
    mutationFn: async () => {
      const trimmedName = name.trim();
      const trimmedSlug = slug.trim().toLowerCase();
      const result = await client.workspace.update(organizationSlug, {
        name: trimmedName,
        slug: trimmedSlug,
      });
      const nextSlug = result.workspace.slug ?? organizationSlug;
      try {
        await storeActiveOrganizationSlugAction(nextSlug);
      } catch {
        // The redirect still lands on the new slug; app-auth repairs a stale cookie.
      }
      return result;
    },
    onSuccess: (data) => {
      toast.success(intl.formatMessage(workspaceSettingsFormMessages.updatedToast));
      const nextSlug = data.workspace.slug ?? organizationSlug;
      router.replace(data.redirectTo);
      router.refresh();
      setEditing(null);
      setName(data.workspace.name);
      setSlug(nextSlug);
    },
    onError: (error) => {
      toast.error(
        goSvcErrorMessage(error, intl.formatMessage(workspaceSettingsFormMessages.updateFailed)),
      );
    },
  });

  const hasChanges =
    name.trim() !== organizationName || slug.trim().toLowerCase() !== organizationSlug;

  function cancelEdit() {
    setName(organizationName);
    setSlug(organizationSlug);
    setEditing(null);
  }

  return (
    <WorkspaceSettingsFormView
      canUpdateWorkspace={canUpdateWorkspace}
      name={name}
      slug={slug}
      editing={editing}
      isPending={updateWorkspace.isPending}
      hasChanges={hasChanges}
      onEdit={setEditing}
      onCancel={cancelEdit}
      onSave={() => updateWorkspace.mutate()}
      onNameChange={setName}
      onSlugChange={setSlug}
    />
  );
}
