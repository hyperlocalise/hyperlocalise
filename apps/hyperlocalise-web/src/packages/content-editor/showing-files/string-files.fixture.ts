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

/** Files made of strings for stories and tests, small ones and ones made to break the viewers. */
const LONG_WORD = "Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichen";

export const SAMPLE_CSV = `key,en,fr
day_pass,Day pass,Billet journée
note,"Bring water,
and a hat.","Prenez de l'eau
et un chapeau."
`;

export const SAMPLE_SRT = `1
00:00:01,000 --> 00:00:03,000
Welcome to the harbour.

2
00:00:04,000 --> 00:00:06,500
<i>Bring water.</i>
And a hat.
`;

export const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 160"><rect width="400" height="160" fill="#0f766e"/><text x="40" y="92" font-family="sans-serif" font-size="36" fill="#fff">Day pass</text></svg>`;

export const SAMPLE_JSON = JSON.stringify(
  { nav: { home: "Home", trips: "Your trips" }, checkout: { pay: "Pay {amount}" } },
  null,
  2,
);

/** Many columns, long and empty cells, markup, four scripts and an emoji made of several parts. */
export const WORST_CSV = [
  "key,en,de,ar,vi,ja,max_length,screenshot_url,notes_for_translator_and_reviewer",
  `checkout.payment.error.card_declined_insufficient_funds_retry_with_other_method,"Your card was declined. Try another payment method, or contact your bank if the problem continues.",Ihre Karte wurde abgelehnt. ${LONG_WORD} ist nicht verfügbar.,تم رفض بطاقتك. جرّب طريقة دفع أخرى (Visa أو Mastercard).,Thẻ của bạn đã bị từ chối. Ẫ Ữ Ộ,カードが拒否されました。別のお支払い方法をお試しください。,255,https://assets.example.com/screens/checkout/2026/12/a8f3c2e1b7d94f60a1c2d3e4f5061728-final-v12@3x.png?token=abc,`,
  "a,A,,,,,,,",
  "html,<b>Save</b> &amp; close,**Sichern**,👩‍👩‍👧‍👦 العائلة,,,,,=SUM(A1:A2)",
].join("\n");

/** What Excel writes in most of Europe. */
export const SEMICOLON_CSV = "key;en;fr\nday_pass;Day pass, adult;Billet journée\n";

/** Hours over 99, a style, a named speaker, a long word, right-to-left text and an empty subtitle. */
export const WORST_VTT = `WEBVTT

STYLE
::cue { color: red }

intro
00:01.000 --> 00:03.500 align:start position:10%
<v Bartholomew>${LONG_WORD} kommt gleich.
- The second speaker talks here as well, for a rather long time, past two lines.

100:00:01.000 --> 100:00:03.500
مرحباً بكم في المدينة

00:05.000 --> 00:06.000

00:07.000 --> 00:08.000
♪
`;

/** One line, as many tools write it. */
export const WORST_JSON = JSON.stringify({
  [`checkout.${"payment.".repeat(16)}title`]: LONG_WORD,
  ar: "مرحبا {name}",
  vi: "Ẫ Ữ Ộ",
  url: `https://example.com/${"path/".repeat(60)}`,
});

/** White on nothing, and only 16 pixels wide. */
export const WHITE_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="7" fill="#fff"/></svg>`;

export const longCsv = (rows: number) =>
  ["key,en,fr", ...Array.from({ length: rows }, (_, row) => `key.${row},Row ${row},`)].join("\n");

export const longJson = (keys: number) =>
  JSON.stringify(
    Object.fromEntries(Array.from({ length: keys }, (_, key) => [`key.${key}`, `Value ${key}`])),
    null,
    2,
  );

export const longSrt = (subtitles: number) =>
  Array.from(
    { length: subtitles },
    (_, index) => `${index + 1}\n00:00:01,000 --> 00:00:03,000\nSubtitle ${index}\n`,
  ).join("\n");

/** A file the browser can fetch without a server. */
export const textFileUrl = (text: string) =>
  `data:application/octet-stream;charset=utf-8,${encodeURIComponent(text)}`;

/** A square that turns, with a word below it. */
export const SAMPLE_ANIMATION = {
  v: "5.7.0",
  fr: 30,
  ip: 0,
  op: 60,
  w: 200,
  h: 200,
  nm: "x",
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: "s",
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        r: {
          a: 1,
          k: [
            { t: 0, s: [0], i: { x: [0.8], y: [0.8] }, o: { x: [0.2], y: [0.2] } },
            { t: 60, s: [90] },
          ],
        },
        p: { a: 0, k: [100, 100, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      shapes: [
        {
          ty: "gr",
          it: [
            { ty: "rc", d: 1, s: { a: 0, k: [80, 80] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 8 } },
            { ty: "fl", c: { a: 0, k: [0.15, 0.35, 0.8, 1] }, o: { a: 0, k: 100 } },
            {
              ty: "tr",
              p: { a: 0, k: [0, 0] },
              a: { a: 0, k: [0, 0] },
              s: { a: 0, k: [100, 100] },
              r: { a: 0, k: 0 },
              o: { a: 0, k: 100 },
            },
          ],
        },
      ],
      ip: 0,
      op: 60,
      st: 0,
      bm: 0,
    },
    {
      ddd: 0,
      ind: 2,
      ty: 5,
      nm: "t",
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        r: { a: 0, k: 0 },
        p: { a: 0, k: [100, 180, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      t: {
        d: {
          k: [
            {
              s: { s: 18, f: "Arial", t: "Welcome", j: 2, tr: 0, lh: 20, ls: 0, fc: [0, 0, 0] },
              t: 0,
            },
          ],
        },
        p: {},
        m: { g: 1, a: { a: 0, k: [0, 0] } },
        a: [],
      },
      ip: 0,
      op: 60,
      st: 0,
      bm: 0,
    },
  ],
  fonts: { list: [{ fName: "Arial", fFamily: "Arial", fStyle: "Regular", ascent: 75 }] },
};
