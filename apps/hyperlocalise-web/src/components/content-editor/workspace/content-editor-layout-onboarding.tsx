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
import { Grid } from "@/components/ui/layout/grid";
import { reaction } from "mobx";
import { observer } from "mobx-react-lite";
import { useEffect, useLayoutEffect } from "react";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import {
  defineOnboardingFlow,
  onboardingAnchorSelector,
  type OnboardingStepContentProps,
} from "@/packages/workspace/onboarding/onboarding-flow";
import { OnboardingFlowHost } from "@/packages/workspace/onboarding/onboarding-flow-host";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { CONTENT_EDITOR_LAYOUT_PRESET_LABELS } from "./content-editor-layout-labels";
import {
  CONTENT_EDITOR_LAYOUT_BUTTON_ANCHOR,
  useContentEditorLayoutPresets,
} from "./content-editor-layout-menu";
import { contentEditorLayoutOnboardingMessages as messages } from "./content-editor-layout-onboarding.messages";
import { ContentEditorLayoutPresetThumbnail } from "./content-editor-layout-preset-thumbnail";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import { CONTENT_EDITOR_WORKSPACE_ID } from "./content-editor-workspace-dom";
import { panelName } from "./content-editor-workspace-drop-place";
import { CONTENT_EDITOR_TIPS } from "./store/content-editor-guidance-store";
import type { ContentEditorLayoutChangeSummary } from "./views/content-editor-layout-change-summary";
import { getContentEditorView } from "./views/content-editor-view-registry";
import {
  CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID,
  isContentEditorViewId,
  type ContentEditorLayoutModel,
} from "./views/content-editor-workspace-layout-model";
import { listLayoutTabsets } from "./views/content-editor-workspace-layout-slots";

/** One nudge toast at a time. */
export const CONTENT_EDITOR_NUDGE_TOAST_ID = "content-editor-layout-nudge";
/** Long enough to read and decide; it shows once per pair. */
const NUDGE_TOAST_DURATION_MS = 15_000;

const WORKSPACE = `#${CONTENT_EDITOR_WORKSPACE_ID}`;

/** The starting layouts as pictures, each with one line on when it fits. */
const ContentEditorLayoutPicker = observer(function ContentEditorLayoutPicker({
  controls,
}: OnboardingStepContentProps) {
  const intl = useIntl();
  const family = useContentEditorWorkspace().layout.family;
  const { presets, applyPreset } = useContentEditorLayoutPresets();
  if (!family) {
    return null;
  }
  return (
    <Grid tagName="ul" columns={{ base: 2, small: 3, large: 4 }} spacing="1u">
      {presets.map((preset) => {
        const labels = CONTENT_EDITOR_LAYOUT_PRESET_LABELS[preset];
        const name = intl.formatMessage(labels.name);
        const hint = intl.formatMessage(labels.hint);
        return (
          <Box tagName="li" key={preset}>
            <button
              type="button"
              className="flex size-full flex-col gap-1.5 rounded-lg border border-border p-2 text-start outline-none hover:border-primary/60 hover:bg-accent-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              onClick={() => {
                applyPreset(preset);
                controls.complete();
              }}
            >
              <ContentEditorLayoutPresetThumbnail preset={preset} family={family} />
              <Text tagName="span" size="small" weight="medium" tone="content">
                {name}
              </Text>
              <Text tagName="span" size="xsmall" tone="subtle">
                {hint}
              </Text>
            </button>
          </Box>
        );
      })}
    </Grid>
  );
});

/** The first-run card: one click picks a starting layout, then the tour follows. */
export const CONTENT_EDITOR_FIRST_RUN_FLOW = defineOnboardingFlow({
  id: CONTENT_EDITOR_TIPS.firstRun,
  // Skip keeps the current layout; the tour still explains it.
  skipBehavior: "complete",
  continueWith: CONTENT_EDITOR_TIPS.tour,
  steps: [
    {
      id: "pick-layout",
      kind: "card",
      size: "wide",
      footer: "skip-only",
      title: messages.pickerTitle,
      description: messages.pickerDescription,
      content: ContentEditorLayoutPicker,
    },
  ],
});

/** Three coach marks: the centre, a panel tab, the Layout button. */
export const CONTENT_EDITOR_LAYOUT_TOUR_FLOW = defineOnboardingFlow({
  id: CONTENT_EDITOR_TIPS.tour,
  steps: [
    {
      id: "center",
      kind: "coach-mark",
      target: `${WORKSPACE} [data-tabset-id="${CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID}"]`,
      position: "inside",
      side: "bottom",
      title: messages.tourCenterTitle,
      description: messages.tourCenterBody,
      skipLabel: messages.skipTour,
    },
    {
      id: "panels",
      kind: "coach-mark",
      target: [
        `${WORKSPACE} [data-tabset-id]:not([data-tabset-id="${CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID}"]) [data-tab]`,
      ],
      side: "bottom",
      align: "start",
      title: messages.tourPanelsTitle,
      description: messages.tourPanelsBody,
      skipLabel: messages.skipTour,
    },
    {
      id: "layout-menu",
      kind: "coach-mark",
      target: onboardingAnchorSelector(CONTENT_EDITOR_LAYOUT_BUTTON_ANCHOR),
      side: "bottom",
      align: "end",
      title: messages.tourLayoutTitle,
      description: messages.tourLayoutBody,
      skipLabel: messages.skipTour,
    },
  ],
});

export const CONTENT_EDITOR_LAYOUT_ONBOARDING_FLOWS = [
  CONTENT_EDITOR_FIRST_RUN_FLOW,
  CONTENT_EDITOR_LAYOUT_TOUR_FLOW,
];

/** Changes that move a panel; after one, tabs stop explaining how to move them. */
const MOVE_KINDS: ReadonlySet<ContentEditorLayoutChangeSummary["kind"]> = new Set([
  "moved",
  "beside",
  "joined",
  "floated",
  "popped-out",
]);

/** The tool each open tabset shows, by tabset id. */
function selectedTools(model: ContentEditorLayoutModel | null) {
  const selected = new Map<string, string>();
  if (!model) {
    return selected;
  }
  for (const tabset of listLayoutTabsets(model.root)) {
    const view = tabset.selectedId ?? tabset.tabs[0]?.id;
    if (
      !tabset.collapsed &&
      isContentEditorViewId(view) &&
      getContentEditorView(view).kind === "tool"
    ) {
      selected.set(tabset.id, view);
    }
  }
  return selected;
}

/**
 * The editor's layout guidance: registers its flows, opens the first-run card once,
 * retires the tab tooltip after the first move, and offers to show two panels side by
 * side when someone keeps switching between them. Mount it inside the workspace host.
 */
export function ContentEditorLayoutOnboarding() {
  const intl = useIntl();
  const { guidance, layout } = useContentEditorWorkspace();

  useLayoutEffect(() => {
    guidance.registerFlows(CONTENT_EDITOR_LAYOUT_ONBOARDING_FLOWS);
  }, [guidance]);

  useEffect(() => {
    guidance.startFlow(CONTENT_EDITOR_TIPS.firstRun);
  }, [guidance]);

  useEffect(() => {
    const disposeMoves = reaction(
      () => layout.lastChange,
      (change) => {
        if (change && MOVE_KINDS.has(change.summary.kind)) {
          guidance.markSeen(CONTENT_EDITOR_TIPS.tabTooltip);
        }
      },
    );
    // Switching tabs in one panel: the tool a tabset shows changes while it stays open.
    const disposeSwitches = reaction(
      () => selectedTools(layout.model),
      (next, previous) => {
        for (const [tabsetId, view] of next) {
          const before = previous.get(tabsetId);
          if (before && before !== view) {
            guidance.recordSwitch(tabsetId, before, view);
          }
        }
      },
    );
    const disposeNudge = reaction(
      () => guidance.nudge,
      (nudge) => {
        if (!nudge || !isContentEditorViewId(nudge.from) || !isContentEditorViewId(nudge.to)) {
          return;
        }
        const { from, to, tipId } = nudge;
        // oxlint-disable-next-line hyperlocalise/no-success-toast -- A tip about two panels, not the result of an action.
        toast(
          intl.formatMessage(messages.nudge, {
            first: panelName(intl, from),
            second: panelName(intl, to),
          }),
          {
            id: CONTENT_EDITOR_NUDGE_TOAST_ID,
            duration: NUDGE_TOAST_DURATION_MS,
            action: {
              label: intl.formatMessage(messages.nudgeAccept),
              // The panel on screen stays put; the other one opens beside it.
              onClick: () => layout.placeViewBeside(from, to),
            },
            cancel: {
              label: intl.formatMessage(messages.nudgeDecline),
              onClick: () => undefined,
            },
          },
        );
        // Shown means answered: each pair is offered once, whatever the person does.
        guidance.resolveNudge(tipId);
      },
    );
    return () => {
      disposeMoves();
      disposeSwitches();
      disposeNudge();
    };
  }, [guidance, intl, layout]);

  return <OnboardingFlowHost store={guidance} />;
}
