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
import { GitDiffIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

import { contentEditorTranslationChangesMessages as messages } from "./translation-changes.messages";

export type ContentEditorChangesToggle = { shown: boolean; toggle: () => void };

/** Shows or hides what changed in the open string's translation. */
export function ShowChangesButton({ changes }: { changes: ContentEditorChangesToggle }) {
  return (
    <Button type="button" variant="ghost" size="xs" onClick={changes.toggle}>
      <GitDiffIcon className="size-3" aria-hidden />
      <FormattedMessage {...(changes.shown ? messages.hideChanges : messages.showChanges)} />
    </Button>
  );
}

/** The same choice in the string menu. */
export function ContentEditorShowChangesMenuItem({
  changes,
}: {
  changes: ContentEditorChangesToggle;
}) {
  return (
    <DropdownMenuItem onClick={changes.toggle}>
      <GitDiffIcon className="size-4" aria-hidden />
      <FormattedMessage {...(changes.shown ? messages.hideChanges : messages.showChanges)} />
    </DropdownMenuItem>
  );
}
