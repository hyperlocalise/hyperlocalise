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
import { createContext, useContext } from "react";

/** Whose activity to show: a string, or a group of identical strings. */
export type SegmentActivitySelection = {
  segmentId?: string;
  groupId?: string;
  sourcePath?: string;
  sourcePaths?: string;
  targetLocale?: string;
  label: string;
};

export const SegmentActivityOpenerContext = createContext<
  ((selection: SegmentActivitySelection) => void) | null
>(null);

/** Returns a function that opens the activity sheet, or null where there is none. */
export function useSegmentActivityOpener() {
  return useContext(SegmentActivityOpenerContext);
}
