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

import { FileKindIcon } from "./file-kind-icon";
import type { FileProgress } from "./file-progress";

/** A rounded square around the 32px tile. It starts at the top, in the middle, and goes clockwise. */
const OUTLINE =
  "M20 1.5H29A9.5 9.5 0 0 1 38.5 11V29A9.5 9.5 0 0 1 29 38.5H11A9.5 9.5 0 0 1 1.5 29V11A9.5 9.5 0 0 1 11 1.5H20";

/**
 * A file's kind, with its upload around it: the outline fills as the bytes go, turns while the
 * server finishes, and becomes a check. It takes the same room in every state. Say the state in
 * words beside it, because a screen reader gets only the kind.
 */
export function FileProgressIcon({
  path,
  progress,
  size = "medium",
}: {
  path: string;
  progress: FileProgress;
  /** `small` is 24px, for a toolbar or the app's header. */
  size?: "small" | "medium";
}) {
  const { state } = progress;
  const sent = state === "sending" ? Math.min(Math.max(progress.sent, 0), 1) : 0;
  const full = state === "finishing" || state === "done" || state === "failed";
  return (
    <span
      data-slot="file-progress-icon"
      data-state={state}
      className={cn(
        "file-progress relative grid shrink-0 place-items-center",
        size === "small" ? "size-6" : "size-10",
      )}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 40 40"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="absolute inset-0 size-full"
      >
        <path d={OUTLINE} className="file-progress-track" />
        <path
          d={OUTLINE}
          pathLength={100}
          className="file-progress-fill"
          style={{ strokeDashoffset: full ? 0 : 100 - sent * 100 }}
        />
        {state === "finishing" ? (
          <path d={OUTLINE} pathLength={100} className="file-progress-turn" />
        ) : null}
      </svg>
      <span className="file-progress-tile relative grid">
        <FileKindIcon path={path} size={size === "small" ? "small" : "large"} />
        {state === "done" || state === "failed" ? (
          <Badge key={state} state={state} size={size} />
        ) : null}
      </span>
    </span>
  );
}

function Badge({ state, size }: { state: "done" | "failed"; size: "small" | "medium" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="white"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn(
        "file-progress-badge absolute -end-1 -bottom-1 rounded-full ring-background",
        size === "small" ? "size-3 ring-1" : "size-4 ring-2",
      )}
    >
      <circle
        cx="8"
        cy="8"
        r="8"
        stroke="none"
        className={cn(state === "done" ? "fill-success-solid" : "fill-destructive-solid")}
      />
      {state === "done" ? (
        <path className="file-progress-check" pathLength={1} d="M4.6 8.3 7 10.6 11.4 5.8" />
      ) : (
        <path d="M8 4.3v4.2M8 11.4v.1" />
      )}
    </svg>
  );
}
