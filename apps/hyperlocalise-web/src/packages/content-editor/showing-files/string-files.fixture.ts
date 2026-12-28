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

/** Exported from a web page: a heading, inline codes, HTML as text and one string not translated. */
export const SAMPLE_XLIFF = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file original="guide.html" source-language="en" target-language="fr" datatype="html"><body>
    <trans-unit id="1" restype="x-h1"><source>Travel guide</source><target>Guide de voyage</target></trans-unit>
    <trans-unit id="2"><source>Welcome to the <g id="1" ctype="bold">harbour city</g>. Read the <bpt id="2">&lt;a href="/terms"&gt;</bpt>terms<ept id="2">&lt;/a&gt;</ept> before you start.</source><target>Bienvenue dans la <g id="1" ctype="bold">ville portuaire</g>. Lisez les <bpt id="2">&lt;a href="/terms"&gt;</bpt>conditions<ept id="2">&lt;/a&gt;</ept> avant de commencer.</target></trans-unit>
    <trans-unit id="3"><source>&lt;h2&gt;Bring&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Water&lt;/li&gt;&lt;li&gt;A &lt;em&gt;hat&lt;/em&gt;&lt;/li&gt;&lt;/ul&gt;</source><target>&lt;h2&gt;À prendre&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;De l'eau&lt;/li&gt;&lt;li&gt;Un &lt;em&gt;chapeau&lt;/em&gt;&lt;/li&gt;&lt;/ul&gt;</target></trans-unit>
    <trans-unit id="4"><source>Your ferry leaves at <x id="TIME" equiv-text="{{time}}"/>.</source><target>Votre ferry part à <x id="TIME" equiv-text="{{time}}"/>.</target></trans-unit>
    <trans-unit id="5"><source>See you soon.</source></trans-unit>
  </body></file>
</xliff>`;

/** A page of a manual, with a list, a table and a tag of the writer's own. */
export const SAMPLE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<topic id="guide">
  <title>Guide de voyage</title>
  <shortdesc>Bienvenue dans la <b>ville portuaire</b>.</shortdesc>
  <body>
    <section>
      <title>À prendre</title>
      <ol><li>De l'eau</li><li>Un <i>chapeau</i><ul><li>de paille</li></ul></li></ol>
    </section>
    <section>
      <title>Tarifs</title>
      <table><thead><row><entry>Billet</entry><entry>Prix</entry></row></thead>
        <tbody><row><entry>Pass journée</entry><entry>20 €</entry></row></tbody></table>
    </section>
    <openingHours>De 9 h à 18 h</openingHours>
  </body>
</topic>`;

export const ANDROID_XML = `<resources>
  <string name="nav_home">L\\'accueil</string>
  <plurals name="tickets"><item quantity="one">%d billet</item><item quantity="other">%d billets</item></plurals>
</resources>`;

/** Two files, XLIFF 2 segments, a namespace prefix, right-to-left text and a word that never ends. */
export const WORST_XLIFF = `<x:xliff version="2.0" xmlns:x="urn:oasis:names:tc:xliff:document:2.0" srcLang="en" trgLang="ar">
  <x:file id="f1" original="content/marketing/very/deep/${"folder/".repeat(12)}page.html"><x:unit id="u1">
    <x:segment><x:source>First <x:pc id="1" subType="xlf:b">bold</x:pc>.</x:source><x:target>أولاً <x:pc id="1" subType="xlf:b">غامق</x:pc>.</x:target></x:segment>
    <x:ignorable><x:source> </x:source></x:ignorable>
    <x:segment><x:source>Second.</x:source></x:segment>
  </x:unit></x:file>
  <x:file id="f2"><x:unit id="u2"><x:segment><x:source>${LONG_WORD.repeat(4)}</x:source><x:target>${LONG_WORD.repeat(4)}</x:target></x:segment></x:unit></x:file>
</x:xliff>`;

export const longXml = (paragraphs: number) =>
  `<doc>${Array.from({ length: paragraphs }, (_, index) => `<p>Paragraph ${index}</p>`).join("")}</doc>`;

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
