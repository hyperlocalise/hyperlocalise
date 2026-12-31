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
/** Whether an ellipsis or a line clamp hides part of this element's text. */
export function cutsText(element: Element) {
  const { textOverflow, webkitLineClamp } = getComputedStyle(element);
  if (textOverflow !== "ellipsis" && !Number.parseInt(webkitLineClamp, 10)) return false;
  return element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight;
}
