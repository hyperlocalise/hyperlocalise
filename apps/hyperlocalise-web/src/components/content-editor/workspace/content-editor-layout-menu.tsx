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
import {
  ArrowCounterClockwiseIcon,
  ArrowSquareOutIcon,
  ArrowUUpLeftIcon,
  SignpostIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useMemo } from "react";
import { useIntl } from "react-intl";

import { useViewToolbarExtension } from "@/components/ui/view-toolbar-connected";
import type { ViewToolbarExtension, ViewToolbarStore } from "@/components/ui/view-toolbar-store";

import { isNativeContentEditorProviderKind } from "@/components/content-editor/shared/content-editor-native-project";

import { isContentEditorDensity } from "@/packages/content-editor/browsing-strings/row-density";
import { CONTENT_EDITOR_LAYOUT_PRESET_LABELS } from "@/packages/content-editor/arranging-panels/layout-labels";
import { contentEditorLayoutMessages as messages } from "@/packages/content-editor/arranging-panels/layout.messages";
import { useContentEditorRowPreferenceActions } from "./content-editor-row-preferences";
import { contentEditorRowSizeMessages as rowSizeMessages } from "@/packages/content-editor/choosing-row-size/row-size.messages";
import {
  DEFAULT_CONTENT_EDITOR_TEXT_SIZE,
  nextContentEditorTextSize,
} from "@/packages/content-editor/choosing-row-size/text-size";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import { CONTENT_EDITOR_TIPS } from "./store/content-editor-guidance-store";
import {
  CONTENT_EDITOR_COMPACT_ROW_PRESETS,
  CONTENT_EDITOR_LAYOUT_PRESET_IDS,
  isContentEditorLayoutPresetId,
  type ContentEditorLayoutPresetId,
} from "@/packages/content-editor/arranging-panels/starting-layouts";
import { CONTENT_EDITOR_VIEWS } from "@/packages/content-editor/arranging-panels/panels";

/** The help page about arranging the editor (HL-1051). */
export const CONTENT_EDITOR_LAYOUT_HELP_URL =
  "https://hyperlocalise.dev/platform/translation/editor-layout";

/** The Layout button, which the layout tour points at. */
export const CONTENT_EDITOR_LAYOUT_BUTTON_ANCHOR = "content-editor-layout-button";

/**
 * The starting layouts this page offers, and picking one: the grid presets also switch
 * to Compact rows. Read inside an observer.
 */
export function useContentEditorLayoutPresets() {
  const store = useContentEditorWorkspace();
  const { setDensity } = useContentEditorRowPreferenceActions();
  // All languages needs every language's translations, which not every page loads.
  const hasAllLanguages = Boolean(store.viewInputs.inputs?.multilingual);
  const presets = CONTENT_EDITOR_LAYOUT_PRESET_IDS.filter(
    (preset) => preset !== "all-languages" || hasAllLanguages,
  );
  const applyPreset = (preset: ContentEditorLayoutPresetId) => {
    store.layout.applyPreset(preset);
    if (CONTENT_EDITOR_COMPACT_ROW_PRESETS.has(preset) && store.ui.density !== "compact") {
      setDensity("compact");
    }
  };
  return { presets, applyPreset };
}

export const CONTENT_EDITOR_LAYOUT_DISPLAY_EXTENSION_ID = "content-editor-layout";

/**
 * Adds the docked workspace's arrangement to the toolbar's display menu: starting layouts,
 * row size, the panels, lock, undo, reset, and help. Renders nothing itself.
 */
export const ContentEditorLayoutDisplayExtension = observer(
  function ContentEditorLayoutDisplayExtension({ toolbar }: { toolbar: ViewToolbarStore }) {
    const intl = useIntl();
    const store = useContentEditorWorkspace();
    const { presets, applyPreset } = useContentEditorLayoutPresets();
    const { setDensity, setOneLine, setTextSize } = useContentEditorRowPreferenceActions();

    const extension = useMemo<ViewToolbarExtension>(() => {
      const layout = store.layout;
      const label = (descriptor: Parameters<typeof intl.formatMessage>[0]) =>
        intl.formatMessage(descriptor);
      return {
        id: CONTENT_EDITOR_LAYOUT_DISPLAY_EXTENSION_ID,
        order: 0,
        layouts: () => ({
          options: presets.map((preset) => ({
            id: preset,
            label: label(CONTENT_EDITOR_LAYOUT_PRESET_LABELS[preset].name),
            description: label(CONTENT_EDITOR_LAYOUT_PRESET_LABELS[preset].hint),
          })),
          value: layout.family ? layout.startingPresetFor(layout.family) : "",
          onChange: (value) => {
            if (isContentEditorLayoutPresetId(value)) {
              applyPreset(value);
            }
          },
        }),
        displaySelects: () => [
          {
            id: "row-size",
            label: label(rowSizeMessages.rowSizeGroup),
            options: [
              { value: "comfortable", label: label(rowSizeMessages.comfortable) },
              { value: "compact", label: label(rowSizeMessages.compact) },
            ],
            value: store.ui.density,
            onChange: (value) => {
              if (isContentEditorDensity(value)) {
                setDensity(value);
              }
            },
          },
        ],
        displaySteppers: () => {
          const { textSize } = store.ui;
          const smaller = nextContentEditorTextSize(textSize, "smaller");
          const larger = nextContentEditorTextSize(textSize, "larger");
          const size = textSize / 100;
          return [
            {
              id: "text-size",
              label: label(rowSizeMessages.textSize),
              value: intl.formatNumber(size, { style: "percent" }),
              decreaseLabel: label(rowSizeMessages.smallerText),
              increaseLabel: label(rowSizeMessages.largerText),
              resetLabel: intl.formatMessage(rowSizeMessages.resetTextSize, { size }),
              onDecrease: smaller === null ? undefined : () => setTextSize(smaller),
              onIncrease: larger === null ? undefined : () => setTextSize(larger),
              onReset:
                textSize === DEFAULT_CONTENT_EDITOR_TEXT_SIZE
                  ? undefined
                  : () => setTextSize(DEFAULT_CONTENT_EDITOR_TEXT_SIZE),
            },
          ];
        },
        displayToggles: () => [
          {
            id: "one-line",
            label: label(rowSizeMessages.oneLine),
            checked: store.ui.oneLine,
            onCheckedChange: (checked) => setOneLine(checked),
          },
          {
            id: "show-spaces",
            label: label(rowSizeMessages.showSpaces),
            checked: store.ui.showSpaces,
            onCheckedChange: (checked) => store.ui.setShowSpaces(checked),
          },
          {
            id: "context-notes",
            label: label(rowSizeMessages.contextNotes),
            checked: store.ui.showContextNotes,
            onCheckedChange: (checked) => store.ui.setShowContextNotes(checked),
          },
          ...(isNativeContentEditorProviderKind(store.fileContext.providerKind)
            ? [
                {
                  id: "tm-match-column",
                  label: label(rowSizeMessages.tmMatchColumn),
                  checked: store.ui.showTmMatchColumn,
                  onCheckedChange: (checked: boolean) => store.ui.setShowTmMatchColumn(checked),
                },
                {
                  id: "screenshot-column",
                  label: label(rowSizeMessages.screenshotColumn),
                  checked: store.ui.showScreenshotColumn,
                  onCheckedChange: (checked: boolean) => store.ui.setShowScreenshotColumn(checked),
                },
                {
                  id: "nearby-strings",
                  label: label(rowSizeMessages.nearbyStrings),
                  checked: store.ui.showNearbyStrings,
                  onCheckedChange: (checked: boolean) => store.ui.setShowNearbyStrings(checked),
                },
              ]
            : []),
          {
            id: "lock-layout",
            label: label(messages.lockLayout),
            checked: layout.locked,
            onCheckedChange: (checked) => layout.setLocked(checked),
          },
        ],
        displayPropertiesLabel: () => label(messages.panels),
        displayProperties: () =>
          CONTENT_EDITOR_VIEWS.flatMap((view) => {
            // All languages needs every language's translations, which not every page loads.
            if (view.id === "multilingual" && !store.viewInputs.inputs?.multilingual) {
              return [];
            }
            const shown = !layout.isHidden(view.id);
            return [
              {
                id: view.id,
                label: label(view.title),
                visible: shown,
                // The centre always keeps one surface.
                disabled: shown && !layout.canHide(view.id),
              },
            ];
          }),
        onToggleDisplayProperty: (viewId) => {
          const view = CONTENT_EDITOR_VIEWS.find((candidate) => candidate.id === viewId);
          if (!view) {
            return;
          }
          if (layout.isHidden(view.id)) {
            layout.showView(view.id);
          } else if (layout.canHide(view.id)) {
            layout.hideView(view.id);
          }
        },
        displayActions: () => [
          // Only while there is something to undo; the change's toast offers it too.
          ...(layout.canUndo
            ? [
                {
                  id: "undo-layout",
                  label: label(messages.undoLayoutChange),
                  icon: <ArrowUUpLeftIcon aria-hidden />,
                  onSelect: () => layout.undo(),
                },
              ]
            : []),
          {
            id: "reset-layout",
            label: label(messages.resetLayout),
            icon: <ArrowCounterClockwiseIcon aria-hidden />,
            onSelect: () => layout.resetLayout(),
          },
          {
            id: "change-starting-layout",
            label: label(messages.changeStartingLayout),
            icon: <SquaresFourIcon aria-hidden />,
            onSelect: () => store.guidance.replayFlow(CONTENT_EDITOR_TIPS.firstRun),
          },
          {
            id: "take-tour",
            label: label(messages.takeTour),
            icon: <SignpostIcon aria-hidden />,
            onSelect: () => store.guidance.replayFlow(CONTENT_EDITOR_TIPS.tour),
          },
          {
            id: "learn-more",
            label: label(messages.learnMore),
            icon: <ArrowSquareOutIcon aria-hidden />,
            href: CONTENT_EDITOR_LAYOUT_HELP_URL,
          },
        ],
      };
    }, [applyPreset, intl, presets, setDensity, setOneLine, setTextSize, store]);
    useViewToolbarExtension(toolbar, extension);
    return null;
  },
);
