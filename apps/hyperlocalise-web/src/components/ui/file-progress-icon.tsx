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

/** Where a file is on its way to the server. */
export type FileProgress =
  /** Picked, but not on its way yet. */
  | { state: "picked" }
  | { state: "waiting" }
  /** `sent` is the part of the file that was sent, from 0 to 1. A real number, never a guess. */
  | { state: "sending"; sent: number }
  /** All of it was sent, and the server is still at work. */
  | { state: "finishing" }
  | { state: "done" }
  | { state: "failed" };

/** A rounded square around the 32px tile. It starts at the top, in the middle, and goes clockwise. */
const OUTLINE =
  "M20 1.5H29A9.5 9.5 0 0 1 38.5 11V29A9.5 9.5 0 0 1 29 38.5H11A9.5 9.5 0 0 1 1.5 29V11A9.5 9.5 0 0 1 11 1.5H20";

/**
 * A file's kind, with its upload around it: the outline fills as the bytes go, turns while the
 * server finishes, and becomes a check. It takes the same room in every state. Say the state in
 * words beside it, because a screen reader gets only the kind.
 */
export function FileProgressIcon({ path, progress }: { path: string; progress: FileProgress }) {
  const { state } = progress;
  const sent = state === "sending" ? Math.min(Math.max(progress.sent, 0), 1) : 0;
  const full = state === "finishing" || state === "done" || state === "failed";
  return (
    <span
      data-slot="file-progress-icon"
      data-state={state}
      className="file-progress relative grid size-10 shrink-0 place-items-center"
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
        <FileKindIcon path={path} size="large" />
        {state === "done" || state === "failed" ? <Badge key={state} state={state} /> : null}
      </span>
    </span>
  );
}

function Badge({ state }: { state: "done" | "failed" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="white"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="file-progress-badge absolute -end-1 -bottom-1 size-4 rounded-full ring-2 ring-background"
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
