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

/** A Lottie animation with one line of text, complete enough for the editor to play. */
export function lottieAnimation(text: string) {
  const fixed = (k: number | number[]) => ({ a: 0, k });
  const style = { s: 20, f: "Arial", j: 0, tr: 0, lh: 24, ls: 0, fc: [0, 0, 0] };
  return {
    v: "5.9.0",
    fr: 24,
    ip: 0,
    op: 48,
    w: 320,
    h: 180,
    assets: [],
    fonts: { list: [{ fName: "Arial", fFamily: "Arial", fStyle: "Regular", ascent: 75 }] },
    layers: [
      {
        ty: 5,
        nm: "Caption",
        ind: 1,
        sr: 1,
        ip: 0,
        op: 48,
        st: 0,
        ks: {
          o: fixed(100),
          r: fixed(0),
          p: fixed([20, 90, 0]),
          a: fixed([0, 0, 0]),
          s: fixed([100, 100, 100]),
        },
        t: {
          d: { k: [{ s: { ...style, t: text }, t: 0 }] },
          p: {},
          m: { g: 1, a: fixed([0, 0]) },
          a: [],
        },
      },
    ],
  };
}
