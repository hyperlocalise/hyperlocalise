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
import { cn } from "@/lib/primitives/cn";

import {
  createContentEditorLayoutPreset,
  type ContentEditorLayoutPresetId,
} from "./views/content-editor-layout-presets";
import {
  CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID,
  type ContentEditorLayoutFamily,
  type ContentEditorLayoutNode,
} from "./views/content-editor-workspace-layout-model";

/** Share of the picture for a node that fills what the others leave, like the centre. */
const FILL_WEIGHT = 3;
const REM_PER_WEIGHT = 16;
const PERCENT_PER_WEIGHT = 50;

/** A node's share of its split, from its size in the model. */
function weightOf(node: ContentEditorLayoutNode) {
  const size = node.size;
  if (typeof size === "number") {
    return size / PERCENT_PER_WEIGHT;
  }
  if (typeof size === "string" && size.endsWith("rem")) {
    return Number.parseFloat(size) / REM_PER_WEIGHT;
  }
  return FILL_WEIGHT;
}

function ThumbnailNode({ node }: { node: ContentEditorLayoutNode }) {
  if (node.type === "split") {
    return (
      <div
        className={cn(
          "flex min-h-0 min-w-0 gap-0.5",
          node.orientation === "horizontal" ? "flex-row" : "flex-col",
        )}
        style={{ flex: `${weightOf(node)} 1 0` }}
      >
        {node.children.map((child) => (
          <ThumbnailNode key={child.id} node={child} />
        ))}
      </div>
    );
  }
  const isCenter = node.id === CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID;
  const isRail = node.tabPlacement === "left" || node.tabPlacement === "right";
  if (node.collapsed) {
    // A sidebar tucked into its rail, or a top or bottom panel tucked into its bar.
    return (
      <div
        className={cn("shrink-0 rounded-[2px] bg-muted-foreground/25", isRail ? "w-1.5" : "h-1.5")}
      />
    );
  }
  return (
    <div
      className={cn(
        "flex min-h-0 min-w-0 gap-0.5 rounded-[2px]",
        isCenter ? "bg-primary-solid/35" : "bg-muted-foreground/20",
        node.tabPlacement === "right" && "flex-row-reverse",
      )}
      style={{ flex: `${isCenter ? FILL_WEIGHT : weightOf(node)} 1 0` }}
    >
      {isRail ? <div className="w-1.5 shrink-0 rounded-[2px] bg-muted-foreground/25" /> : null}
    </div>
  );
}

/**
 * A small picture of a starting layout, drawn from the preset's own model so it always
 * matches what picking it does. The place where you translate is tinted.
 */
export function ContentEditorLayoutPresetThumbnail({
  preset,
  family,
  className,
}: {
  preset: ContentEditorLayoutPresetId;
  family: ContentEditorLayoutFamily;
  className?: string;
}) {
  const model = createContentEditorLayoutPreset(preset, family);
  return (
    <div
      aria-hidden
      data-layout-thumbnail={preset}
      className={cn(
        "flex aspect-16/10 w-full overflow-hidden rounded-md border border-border bg-background p-1",
        className,
      )}
    >
      <ThumbnailNode node={model.root} />
    </div>
  );
}
