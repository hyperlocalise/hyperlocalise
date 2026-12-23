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
import type { ReactNode } from "react";

import { cn } from "@/lib/primitives/cn";

import { type SemanticIntent, semanticIntentClasses } from "./semantic-intent";

const CATEGORY_CLASS_NAMES = {
  "category-1": {
    muted: "bg-category-1-muted text-category-1",
    solid: "bg-category-1-solid text-category-1-foreground",
  },
  "category-2": {
    muted: "bg-category-2-muted text-category-2",
    solid: "bg-category-2-solid text-category-2-foreground",
  },
  "category-3": {
    muted: "bg-category-3-muted text-category-3",
    solid: "bg-category-3-solid text-category-3-foreground",
  },
  "category-4": {
    muted: "bg-category-4-muted text-category-4",
    solid: "bg-category-4-solid text-category-4-foreground",
  },
  "category-5": {
    muted: "bg-category-5-muted text-category-5",
    solid: "bg-category-5-solid text-category-5-foreground",
  },
  "category-6": {
    muted: "bg-category-6-muted text-category-6",
    solid: "bg-category-6-solid text-category-6-foreground",
  },
  "category-7": {
    muted: "bg-category-7-muted text-category-7",
    solid: "bg-category-7-solid text-category-7-foreground",
  },
} as const;

const QUIET_CLASS_NAMES = {
  subtle: "bg-muted text-muted-foreground",
  content: "bg-muted text-foreground",
  /** An outline on the page color, for a logo that keeps its own colors. */
  outline: "border border-border bg-background text-foreground",
} as const;

const SIZE_CLASS_NAMES = {
  /** 20px */
  "2xs": "size-5",
  /** 24px */
  xs: "size-6",
  /** 28px */
  sm: "size-7",
  /** 32px */
  md: "size-8",
  /** 36px */
  lg: "size-9",
  /** 40px */
  xl: "size-10",
} as const;

type CategoryTone = keyof typeof CATEGORY_CLASS_NAMES;
type QuietTone = keyof typeof QUIET_CLASS_NAMES;

export type IconTileTone = QuietTone | SemanticIntent | CategoryTone;

export type IconTileProps = {
  children: ReactNode;
  /** `subtle`, `content` and `outline` are quiet. The `category` tones tell kinds apart. */
  tone?: IconTileTone;
  /** `solid` fills the tile, for a finished step. The quiet tones look the same either way. */
  appearance?: "muted" | "solid";
  size?: keyof typeof SIZE_CLASS_NAMES;
  shape?: "rounded" | "circle";
  /** `text` lines the tile up with a title above a description. */
  align?: "center" | "text";
  /**
   * Names the icon for screen readers. Pass it only when no text beside the tile says the same. A
   * tile without a label is hidden from them.
   */
  label?: string;
};

function toneClassNames(tone: IconTileTone, appearance: "muted" | "solid") {
  if (tone in QUIET_CLASS_NAMES) return QUIET_CLASS_NAMES[tone as QuietTone];
  if (tone in CATEGORY_CLASS_NAMES) return CATEGORY_CLASS_NAMES[tone as CategoryTone][appearance];
  return semanticIntentClasses(tone as SemanticIntent, appearance);
}

/** A fixed square or circle that holds one icon, a logo or a step number. */
export function IconTile({
  children,
  tone = "subtle",
  appearance = "muted",
  size = "md",
  shape = "rounded",
  align = "center",
  label,
}: IconTileProps) {
  return (
    <span
      data-slot="icon-tile"
      data-tone={tone}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      className={cn(
        "flex shrink-0 items-center justify-center text-2xs leading-none font-semibold",
        SIZE_CLASS_NAMES[size],
        shape === "circle" ? "rounded-full" : "rounded-lg",
        align === "text" && "mt-0.5",
        toneClassNames(tone, appearance),
      )}
    >
      {children}
    </span>
  );
}
