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
import { useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { DeleteDialog } from "@/components/ui/delete-dialog";

import type { CustomField, CustomFieldUsage } from "./custom-field";
import { definingFieldsMessages as messages } from "./defining-fields.messages";

/** Asks before a field goes, and says how many jobs and projects lose a value. */
export function DeleteFieldDialog({
  field,
  usage,
  isDeleting,
  failure,
  onClose,
  onConfirm,
}: {
  /** Null while the question is closed. */
  field: CustomField | null;
  /** Null until it is known. */
  usage: CustomFieldUsage | null;
  isDeleting: boolean;
  failure?: ReactNode;
  onClose: () => void;
  onConfirm: (field: CustomField) => void;
}) {
  // The words stay while the dialog fades away.
  const [last, setLast] = useState(field);
  if (field && field !== last) setLast(field);
  const total = usage ? usage.jobCount + usage.projectCount : null;

  return (
    <DeleteDialog
      open={field !== null}
      onOpenChange={(open) => {
        if (!open && !isDeleting) onClose();
      }}
      title={<FormattedMessage {...messages.deleteTitle} values={{ name: last?.name ?? "" }} />}
      description={
        total === null ? (
          <FormattedMessage {...messages.deleteUnknown} />
        ) : total === 0 ? (
          <FormattedMessage {...messages.deleteUnused} />
        ) : (
          <FormattedMessage
            {...(usage!.projectCount === 0
              ? messages.deleteFromJobs
              : usage!.jobCount === 0
                ? messages.deleteFromProjects
                : messages.deleteFromBoth)}
            values={{ jobs: usage!.jobCount, projects: usage!.projectCount }}
          />
        )
      }
      confirmLabel={<FormattedMessage {...messages.deleteField} />}
      pending={isDeleting}
      failure={failure}
      onConfirm={() => {
        if (field) onConfirm(field);
      }}
    />
  );
}
