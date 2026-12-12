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
import { FormattedMessage, useIntl } from "react-intl";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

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
  const intl = useIntl();

  return (
    <AlertDialog
      open={removedLocales.length > 0}
      onOpenChange={(open) => {
        if (!open) {
          onCancel();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <FormattedMessage {...messages.title} values={{ count: removedLocales.length }} />
          </AlertDialogTitle>
          <AlertDialogDescription>
            <FormattedMessage
              {...messages.description}
              values={{ locales: intl.formatList(removedLocales, { type: "conjunction" }) }}
            />
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            <FormattedMessage {...messages.cancel} />
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            <FormattedMessage {...messages.confirm} />
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
