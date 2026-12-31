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

const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" width="320" height="200">
  <rect width="320" height="200" fill="#f4f1ea"/>
  <circle cx="130" cy="100" r="72" fill="#c9cdd3"/>
  <circle cx="130" cy="100" r="72" fill="none" stroke="#d2572f" stroke-width="12"/>
  <circle cx="130" cy="100" r="54" fill="#1f2933"/>
  <path d="M130 100V66M130 100l24 14" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
  <path d="M194 66h52" stroke="#d2572f" stroke-width="3"/>
  <text x="252" y="71" font-family="sans-serif" font-size="16" fill="#1f2933">Bezel</text>
</svg>`;

/** A drawing of a watch that points at its bezel. */
export const conceptPictureUrl = `data:image/svg+xml,${encodeURIComponent(DRAWING)}`;
