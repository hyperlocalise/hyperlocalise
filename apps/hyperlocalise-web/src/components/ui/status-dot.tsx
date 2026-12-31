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
import { cn } from "@/lib/primitives/cn";

import type { SemanticIntent } from "./semantic-intent";

const FILL_CLASS_NAMES = {
  neutral: "bg-muted-foreground/60",
  primary: "bg-primary-solid",
  info: "bg-info-solid",
  success: "bg-success-solid",
  warning: "bg-warning-solid",
  destructive: "bg-destructive-solid",
  "category-1": "bg-category-1-solid",
  "category-2": "bg-category-2-solid",
  "category-3": "bg-category-3-solid",
  "category-4": "bg-category-4-solid",
  "category-5": "bg-category-5-solid",
  "category-6": "bg-category-6-solid",
  "category-7": "bg-category-7-solid",
} satisfies Record<SemanticIntent, string> & Record<string, string>;

const RING_CLASS_NAMES = {
  neutral: "border-muted-foreground/60",
  primary: "border-primary-solid",
  info: "border-info-solid",
  success: "border-success-solid",
  warning: "border-warning-solid",
  destructive: "border-destructive-solid",
  "category-1": "border-category-1-solid",
  "category-2": "border-category-2-solid",
  "category-3": "border-category-3-solid",
  "category-4": "border-category-4-solid",
  "category-5": "border-category-5-solid",
  "category-6": "border-category-6-solid",
  "category-7": "border-category-7-solid",
} satisfies Record<keyof typeof FILL_CLASS_NAMES, string>;

export type StatusDotTone = keyof typeof FILL_CLASS_NAMES;

export type StatusDotProps = {
  /** What the state means. The `category` tones tell kinds apart and carry no meaning. */
  tone?: StatusDotTone;
  /** `ring` is hollow, for something not started or not saved. */
  appearance?: "fill" | "ring";
  /** `small` is 6px, for dots inside dense rows. `medium` is 8px. */
  size?: "small" | "medium";
  /** `text` lines the dot up with the first line of small text that wraps. */
  align?: "center" | "text";
  /**
   * Says the state to screen readers. Pass it only when no text beside the dot says it. A dot
   * without a label is hidden from them.
   */
  label?: string;
};

/** A small round mark for a state or a kind. Color alone is not enough, so put its name beside it. */
export function StatusDot({
  tone = "neutral",
  appearance = "fill",
  size = "medium",
  align = "center",
  label,
}: StatusDotProps) {
  return (
    <span
      data-slot="status-dot"
      data-tone={tone}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      className={cn(
        "inline-block shrink-0 rounded-full",
        size === "small" ? "size-1.5" : "size-2",
        align === "text" ? "mt-1.5" : "align-middle",
        appearance === "ring"
          ? cn("border-[1.5px]", RING_CLASS_NAMES[tone])
          : FILL_CLASS_NAMES[tone],
      )}
    />
  );
}
