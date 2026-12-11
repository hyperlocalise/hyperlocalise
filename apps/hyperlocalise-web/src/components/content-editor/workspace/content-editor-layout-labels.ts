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
import type { IntlShape, MessageDescriptor } from "react-intl";

import { assertNever } from "@/lib/primitives/assert-never/assert-never";

import { contentEditorWorkspaceViewModeMessages as viewModeMessages } from "@/components/content-editor/shared/content-editor.messages";

import { contentEditorLayoutMessages as messages } from "./content-editor-layout.messages";
import type { ContentEditorLayoutChangeSummary } from "./views/content-editor-layout-change-summary";
import type { ContentEditorLayoutPresetId } from "./views/content-editor-layout-presets";
import {
  getContentEditorView,
  type ContentEditorViewId,
} from "./views/content-editor-view-registry";
import type { ContentEditorLayoutEdgeSlot } from "./views/content-editor-workspace-layout-slots";

export const CONTENT_EDITOR_LAYOUT_PRESET_LABELS: Record<
  ContentEditorLayoutPresetId,
  { name: MessageDescriptor; hint: MessageDescriptor }
> = {
  sidebars: { name: viewModeMessages.sideBySideView, hint: messages.presetSidebarsHint },
  focus: { name: messages.presetFocus, hint: messages.presetFocusHint },
  "grid-context": { name: messages.presetGridContext, hint: messages.presetGridContextHint },
  review: { name: messages.presetReview, hint: messages.presetReviewHint },
  visual: { name: viewModeMessages.fileView, hint: messages.presetVisualHint },
  "all-languages": {
    name: viewModeMessages.multilingualView,
    hint: messages.presetAllLanguagesHint,
  },
};

/** The names of the places panels can move to, for Move to. */
export const CONTENT_EDITOR_LAYOUT_SLOT_LABELS: Record<
  ContentEditorLayoutEdgeSlot,
  MessageDescriptor
> = {
  left: messages.slotLeft,
  right: messages.slotRight,
  top: messages.slotTop,
  bottom: messages.slotBottom,
};

const MOVED_TO_SLOT_MESSAGES: Record<ContentEditorLayoutEdgeSlot, MessageDescriptor> = {
  left: messages.changeMovedLeft,
  right: messages.changeMovedRight,
  top: messages.changeMovedTop,
  bottom: messages.changeMovedBottom,
};

function panelName(intl: IntlShape, view: ContentEditorViewId) {
  return intl.formatMessage(getContentEditorView(view).title);
}

/** The toast sentence for a layout change, such as "QA moved next to Grid". */
export function formatContentEditorLayoutChange(
  intl: IntlShape,
  summary: ContentEditorLayoutChangeSummary,
): string {
  switch (summary.kind) {
    case "moved":
      return intl.formatMessage(
        summary.slot && summary.slot !== "center"
          ? MOVED_TO_SLOT_MESSAGES[summary.slot]
          : messages.changeMovedSomewhere,
        { panel: panelName(intl, summary.view) },
      );
    case "beside":
      return intl.formatMessage(messages.changeBeside, {
        panel: panelName(intl, summary.view),
        other: panelName(intl, summary.neighbor),
      });
    case "joined":
      return intl.formatMessage(messages.changeJoined, {
        panel: panelName(intl, summary.view),
        other: panelName(intl, summary.neighbor),
      });
    case "floated":
      return intl.formatMessage(messages.changeFloated, { panel: panelName(intl, summary.view) });
    case "popped-out":
      return intl.formatMessage(messages.changePoppedOut, {
        panel: panelName(intl, summary.view),
      });
    case "hidden":
      return intl.formatMessage(messages.changeHidden, { panel: panelName(intl, summary.view) });
    case "shown":
      return intl.formatMessage(messages.changeShown, { panel: panelName(intl, summary.view) });
    case "preset":
      return intl.formatMessage(messages.changePreset, {
        preset: intl.formatMessage(CONTENT_EDITOR_LAYOUT_PRESET_LABELS[summary.preset].name),
      });
    case "reset":
      return intl.formatMessage(messages.changeReset);
    case "changed":
      return intl.formatMessage(messages.changeOther);
    default:
      return assertNever(summary);
  }
}
