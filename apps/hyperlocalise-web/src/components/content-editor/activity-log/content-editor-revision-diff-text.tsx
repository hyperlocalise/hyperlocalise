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
import { formatInternalMarkupForDisplay } from "@/components/content-editor/message-format/content-editor-internal-markup";
import { ChangedText, type ChangedTextProps } from "@/components/ui/changed-text";

/** `ChangedText` for segment text, whose tags are shown the way people read them in the editor. */
export function RevisionDiffText({
  before,
  after,
  locale,
}: Pick<ChangedTextProps, "locale"> & { before: string; after: string }) {
  return (
    <ChangedText
      before={formatInternalMarkupForDisplay(before)}
      after={formatInternalMarkupForDisplay(after)}
      locale={locale}
    />
  );
}
