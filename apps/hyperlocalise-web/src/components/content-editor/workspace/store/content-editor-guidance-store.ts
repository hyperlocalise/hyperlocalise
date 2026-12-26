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
import { OnboardingStore } from "@/packages/workspace/onboarding/onboarding-store";
import {
  createLocalOnboardingTipStorage,
  type OnboardingTipStorage,
} from "@/packages/workspace/onboarding/onboarding-tip-storage";

import { CONTENT_EDITOR_DENSITY_PROMPT_SEEN_STORAGE_KEY } from "../content-editor-density";

/**
 * The editor's tips. Each shows at most once; `nudge:<a>+<b>` tips (one per pair of
 * panels) come from `OnboardingStore.recordSwitch`.
 */
export const CONTENT_EDITOR_TIPS = {
  /** The "How do you like to work?" card, which opened by itself on a first visit until 2026. */
  firstRun: "first_run",
  /** The three-step layout tour after it. */
  tour: "tour",
  /** The caption on someone's first drag. */
  dragHint: "drag_hint",
  /** "Drag to move · ⋯ for more" on tabs, until a panel has been moved once. */
  tabTooltip: "tab_tooltip",
  /** The one-time "try Compact rows" card. */
  densityPrompt: "density_prompt",
} as const;

/** `content-editor-tip:v1:<tip>` = `seen`; the drag hint has used this key since HL-1046. */
export const CONTENT_EDITOR_TIP_STORAGE_PREFIX = "content-editor-tip:v1:";

export function createContentEditorTipStorage(): OnboardingTipStorage {
  return createLocalOnboardingTipStorage({
    prefix: CONTENT_EDITOR_TIP_STORAGE_PREFIX,
    // The Compact rows card was answered under its own key before the guidance store.
    legacyKeys: {
      [CONTENT_EDITOR_TIPS.densityPrompt]: {
        key: CONTENT_EDITOR_DENSITY_PROMPT_SEEN_STORAGE_KEY,
        value: "true",
      },
    },
  });
}

/**
 * Tips seen, nudge counters, the tour on screen and the nudge waiting for an answer: the
 * generic onboarding store, kept on the orchestrator as `guidance`. Its flows are
 * registered by `ContentEditorLayoutOnboarding`, which draws them.
 */
export type ContentEditorGuidanceStore = OnboardingStore;

export function createContentEditorGuidanceStore(
  storage: OnboardingTipStorage = createContentEditorTipStorage(),
): ContentEditorGuidanceStore {
  return new OnboardingStore({ storage });
}
