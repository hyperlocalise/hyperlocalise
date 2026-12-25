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
import type { ComponentProps } from "react";

import { ContentEditorShowChangesButton } from "@/components/content-editor/changes/content-editor-translation-changes-actions";
import { ContentEditorTranslationChangesSection } from "@/components/content-editor/changes/content-editor-translation-changes-section";
import { ContentEditorEditorTargetSection } from "@/packages/content-editor/editing-one-string/translation-section";

import { useWordCompletionSource } from "./word-completion/use-word-completion-source";

/** The translation of the open string, with words to complete and what changed in it. */
export function ContentEditorWorkspaceTranslationSection(
  props: Omit<
    ComponentProps<typeof ContentEditorEditorTargetSection>,
    "completion" | "changesButton" | "changes"
  >,
) {
  const { segment } = props;
  const completion = useWordCompletionSource({
    segmentId: segment.id,
    targetLocale: segment.targetLocale,
  });
  return (
    <ContentEditorEditorTargetSection
      {...props}
      completion={completion}
      changesButton={<ContentEditorShowChangesButton segment={segment} />}
      changes={<ContentEditorTranslationChangesSection segment={segment} />}
    />
  );
}
