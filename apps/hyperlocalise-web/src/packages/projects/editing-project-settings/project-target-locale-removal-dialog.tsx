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
import { LanguageList } from "@/components/ui/language";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormattedMessage } from "react-intl";

import { projectTargetLocaleRemovalDialogMessages as messages } from "./project-target-locale-removal-dialog.messages";

/** Asks before saving project locales that remove one or more target locales. */
export function ProjectTargetLocaleRemovalDialog({
  removedLocales,
  onCancel,
  onConfirm,
}: {
  /** Locales the save would remove; the dialog is open while this is not empty. */
  removedLocales: readonly string[];
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open={removedLocales.length > 0}
      onOpenChange={(open) => {
        if (!open) {
          onCancel();
        }
      }}
      title={<FormattedMessage {...messages.title} values={{ count: removedLocales.length }} />}
      description={
        <FormattedMessage
          {...messages.description}
          values={{ locales: <LanguageList locales={removedLocales} show="name" /> }}
        />
      }
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      confirmLabel={<FormattedMessage {...messages.confirm} />}
      destructive
      onConfirm={onConfirm}
    />
  );
}
