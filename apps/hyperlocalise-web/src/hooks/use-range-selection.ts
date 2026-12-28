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
import { useEffect, useRef } from "react";

/**
 * Lets people hold Shift to select every row between two checkboxes. Call the returned function from
 * each row's `Checkbox`: `onCheckedChange={(checked, { shiftKey }) => select(id, checked === true, shiftKey)}`.
 * With Shift, every row from the last one clicked to this one takes the new state.
 */
export function useRangeSelection({
  ids,
  selectedCount,
  onSelect,
}: {
  /** The rows people can select, in the order they are on screen. */
  ids: readonly string[];
  /** With nothing selected, Shift starts again from the row that is clicked. */
  selectedCount: number;
  onSelect: (ids: readonly string[], selected: boolean) => void;
}) {
  const anchorRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedCount === 0) anchorRef.current = null;
  }, [selectedCount]);

  return (id: string, selected: boolean, shiftKey: boolean) => {
    const from = shiftKey && anchorRef.current !== null ? ids.indexOf(anchorRef.current) : -1;
    const to = ids.indexOf(id);
    anchorRef.current = id;
    onSelect(
      from === -1 || to === -1 ? [id] : ids.slice(Math.min(from, to), Math.max(from, to) + 1),
      selected,
    );
  };
}
