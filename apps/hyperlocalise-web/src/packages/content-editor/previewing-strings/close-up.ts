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

type Area = { left: number; top: number; width: number; height: number };

/** A row is at least this tall for its picture's width: one line of Compact text. */
const SHORTEST_FRAME = 0.37;
/** A frame at its full height is 3:2. */
const FULL_FRAME = 2 / 3;
/** Shows at most this many times closer, so that the picture stays recognisable. */
const CLOSEST_SHARE = 0.3;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Where to put `share` of the picture so that `point` is in the middle, without going past an edge. */
function position(point: number, share: number) {
  return share >= 1 ? 0.5 : clamp((point - share / 2) / (1 - share));
}

/**
 * How to place a picture in a small frame so that the marked place can be recognised. All numbers
 * are percentages: `width` of the frame, `x` and `y` for both the picture's own point and the point
 * of the frame it lies on. So it fits a frame of any height, and the row decides that. Without a
 * marker, the picture fills the frame from its top.
 */
export function closeUp(picture: { width: number; height: number }, marker: Area | null) {
  const ratio = picture.height / picture.width;
  if (!marker) {
    // As wide as the frame, or wider when the picture is too flat to fill it.
    const share = Math.min(1, ratio / FULL_FRAME);
    return { width: 100 / share, x: 50, y: 0 };
  }
  const share = Math.min(
    1,
    Math.max(
      CLOSEST_SHARE,
      (2 * marker.width) / 100,
      (2 * marker.height * ratio) / 100 / FULL_FRAME,
    ),
  );
  const x = position((marker.left + marker.width / 2) / 100, share);
  const y = position((marker.top + marker.height / 2) / 100, (share * SHORTEST_FRAME) / ratio);
  return { width: 100 / share, x: x * 100, y: y * 100 };
}
