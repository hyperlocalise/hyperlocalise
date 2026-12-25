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
"use client";

import { type ReactNode, useState } from "react";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";

import type { ProjectListRow } from "./project-list";
import { saveAsTemplateDialogMessages as messages } from "./save-as-template-dialog.messages";

const TEMPLATE_NAME_MAX = 200;

/** Names a new project template that copies the project's settings and attachments. */
export function SaveAsTemplateDialog({
  project,
  isSaving,
  failure,
  onOpenChange,
  onSave,
}: {
  project: ProjectListRow | null;
  isSaving: boolean;
  /** Why the template wasn't saved. The dialog stays open, so people can choose another name. */
  failure?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSave: (input: { projectId: string; name: string }) => void;
}) {
  const intl = useIntl();
  const [shown, setShown] = useState(project);
  const [name, setName] = useState(project?.name ?? "");
  const [attempted, setAttempted] = useState(false);
  if (project !== shown) {
    setShown(project);
    // The name stays while the dialog fades out.
    if (project && project.id !== shown?.id) {
      setName(project.name);
      setAttempted(false);
    }
  }
  const trimmed = name.trim();
  const error = !trimmed
    ? intl.formatMessage(messages.nameRequired)
    : trimmed.length > TEMPLATE_NAME_MAX
      ? intl.formatMessage(messages.nameTooLong, { max: TEMPLATE_NAME_MAX })
      : undefined;

  return (
    <FormDialog
      open={project !== null}
      onOpenChange={(open) => {
        if (open || !isSaving) onOpenChange(open);
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      showDescription
      failure={failure}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={isSaving}
      onSubmit={() => {
        setAttempted(true);
        if (project && !error) onSave({ projectId: project.id, name: trimmed });
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.nameLabel)}
        value={name}
        disabled={isSaving}
        error={attempted ? error : undefined}
        onValueChange={setName}
      />
    </FormDialog>
  );
}
