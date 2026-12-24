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
import { useMemo } from "react";

import { formatInternalMarkupForDisplay } from "@/components/content-editor/message-format/content-editor-internal-markup";

import { diffRevisionText } from "./content-editor-revision-diff";

/**
 * `after` with its changes since `before` marked: what was removed is struck through and what was
 * added is underlined, so the marks do not rely on color.
 */
export function RevisionDiffText({
  before,
  after,
  locale,
}: {
  before: string;
  after: string;
  /** The language of both texts, to tell its words apart. */
  locale?: string;
}) {
  const parts = useMemo(
    () =>
      diffRevisionText(
        formatInternalMarkupForDisplay(before),
        formatInternalMarkupForDisplay(after),
        locale,
      ),
    [after, before, locale],
  );
  return parts.map((part, index) =>
    part.kind === "added" ? (
      <ins key={index} className="bg-success-muted decoration-1 underline-offset-2">
        {part.text}
      </ins>
    ) : part.kind === "removed" ? (
      <del key={index} className="bg-destructive-muted text-destructive">
        {part.text}
      </del>
    ) : (
      part.text
    ),
  );
}
