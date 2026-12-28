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
import { observer } from "mobx-react-lite";
import type { ComponentProps } from "react";

import { useContentEditorChangesToggle } from "@/components/content-editor/changes/content-editor-translation-changes-actions";
import { ContentEditorSegmentActionsMenu } from "@/packages/content-editor/changing-strings/string-actions-menu";

import { useContentEditorSegmentEditSelection } from "./use-segment-edit-selection";

/** The menu of a string in the open file, which shows changes and opens split strings. */
export const ContentEditorWorkspaceSegmentActionsMenu = observer(
  function ContentEditorWorkspaceSegmentActionsMenu(
    props: Omit<
      ComponentProps<typeof ContentEditorSegmentActionsMenu>,
      "changesToggle" | "onSelectString"
    >,
  ) {
    return (
      <ContentEditorSegmentActionsMenu
        {...props}
        changesToggle={useContentEditorChangesToggle(props.segment)}
        onSelectString={useContentEditorSegmentEditSelection()}
      />
    );
  },
);
