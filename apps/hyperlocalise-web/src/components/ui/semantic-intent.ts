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
/** The theme's shared vocabulary for status and notice meaning. */
export const SEMANTIC_INTENTS = [
  "primary",
  "info",
  "destructive",
  "success",
  "warning",
  "neutral",
] as const;

export type SemanticIntent = (typeof SEMANTIC_INTENTS)[number];
export type SemanticAppearance = "solid" | "muted";

export interface SemanticIntentProps {
  /** Supplying intent or appearance opts into semantic styling, overriding legacy variant. */
  intent?: SemanticIntent;
  appearance?: SemanticAppearance;
}

// Keep full utility names here so Tailwind can discover every intent/appearance pair.
const SEMANTIC_INTENT_CLASSES = {
  primary: {
    solid: "border-primary-solid bg-primary-solid text-primary-foreground",
    muted: "border-primary-border bg-primary-muted text-primary",
  },
  info: {
    solid: "border-info-solid bg-info-solid text-info-foreground",
    muted: "border-info-border bg-info-muted text-info",
  },
  destructive: {
    solid: "border-destructive-solid bg-destructive-solid text-destructive-foreground",
    muted: "border-destructive-border bg-destructive-muted text-destructive",
  },
  success: {
    solid: "border-success-solid bg-success-solid text-success-foreground",
    muted: "border-success-border bg-success-muted text-success",
  },
  warning: {
    solid: "border-warning-solid bg-warning-solid text-warning-foreground",
    muted: "border-warning-border bg-warning-muted text-warning",
  },
  neutral: {
    solid: "border-neutral-solid bg-neutral-solid text-neutral-foreground",
    muted: "border-neutral-border bg-neutral-muted text-neutral",
  },
} satisfies Record<SemanticIntent, Record<SemanticAppearance, string>>;

export function semanticIntentClasses(intent: SemanticIntent, appearance: SemanticAppearance) {
  return SEMANTIC_INTENT_CLASSES[intent][appearance];
}
