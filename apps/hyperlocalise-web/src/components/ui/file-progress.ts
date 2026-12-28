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

/** The state for the bytes an upload reports. The server is still at work after the last one. */
export function progressOfBytes(sent: number, total: number): FileProgress {
  return sent < total ? { state: "sending", sent: sent / total } : { state: "finishing" };
}
