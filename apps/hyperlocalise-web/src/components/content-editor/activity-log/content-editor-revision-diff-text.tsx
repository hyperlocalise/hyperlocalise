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
import { MessageText } from "@/components/content-editor/message-format/message-text";
import { ChangedText, type ChangedTextProps } from "@/components/ui/changed-text";

/** `ChangedText` for a source text or a translation, with its placeholders and tags as chips. */
export function RevisionDiffText(props: Omit<ChangedTextProps, "renderText" | "whole">) {
  return <ChangedText {...props} renderText={(text) => <MessageText text={text} />} />;
}
