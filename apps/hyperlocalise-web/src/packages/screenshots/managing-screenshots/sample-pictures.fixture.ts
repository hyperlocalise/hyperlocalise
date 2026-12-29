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
const FONT = `font-family="Arial, sans-serif"`;
const picture = (w: number, h: number, body: string, bg = "#fff") =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${bg}"/>${body}</svg>`)}`;
const box = (x: number, y: number, w: number, h: number, f: string, rx = 6, o = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" ${o}/>`;
const text = (x: number, y: number, s: string, z = 18, f = "#111827", b = 400, a = "start") =>
  `<text x="${x}" y="${y}" font-size="${z}" font-weight="${b}" fill="${f}" text-anchor="${a}" ${FONT}>${s}</text>`;
const nav = (d = false) =>
  box(0, 0, 1280, 64, d ? "#0b1220" : "#fff", 0) +
  box(0, 63, 1280, 1, d ? "#1f2937" : "#e5e7eb", 0) +
  `<circle cx="44" cy="32" r="13" fill="#0f766e"/>` +
  text(68, 39, "Northwind", 20, d ? "#fff" : "#111827", 700) +
  ["Shop", "Journal", "Help"]
    .map((s, i) => text(900 + i * 100, 38, s, 16, d ? "#cbd5e1" : "#4b5563"))
    .join("") +
  box(1190, 18, 56, 28, "#0f766e", 14) +
  text(1218, 37, "Bag", 14, "#fff", 700, "middle");
/** Made-up screens, so the gallery looks like one with real pictures. */
export const samplePictures = {
  checkout: (d = false, de = false) => {
    const ink = d ? "#f8fafc" : "#111827",
      pan = d ? "#111c30" : "#f8fafc",
      ln = d ? "#334155" : "#d1d5db";
    const L = de
      ? [
          "Kasse",
          "E-Mail",
          "Lieferadresse",
          "Kartennummer",
          "Jetzt bezahlen",
          "Bestellung",
          "Gesamt",
        ]
      : ["Checkout", "Email", "Delivery address", "Card number", "Pay now", "Your order", "Total"];
    return picture(
      1280,
      800,
      nav(d) +
        text(90, 140, L[0]!, 38, ink, 700) +
        [1, 2, 3]
          .map(
            (n, i) =>
              text(90, 192 + i * 104, L[n]!, 16, d ? "#cbd5e1" : "#4b5563") +
              box(90, 206 + i * 104, 600, 52, d ? "#0f172a" : "#fff", 8, `stroke="${ln}"`),
          )
          .join("") +
        box(90, 520, 600, 60, "#0f766e", 10) +
        text(390, 558, L[4]!, 20, "#fff", 700, "middle") +
        box(780, 110, 410, 470, pan, 14) +
        text(810, 158, L[5]!, 22, ink, 700) +
        [0, 1, 2]
          .map(
            (i) =>
              box(810, 190 + i * 92, 70, 70, ["#fcd34d", "#a7f3d0", "#fca5a5"][i]!, 10) +
              text(900, 220 + i * 92, ["Linen shirt", "Garden mug", "Wool scarf"][i]!, 17, ink) +
              text(1160, 220 + i * 92, ["$64", "$18", "$42"][i]!, 17, ink, 700, "end"),
          )
          .join("") +
        box(810, 480, 350, 1, ln, 0) +
        text(810, 530, L[6]!, 20, ink, 700) +
        text(1160, 530, "$124", 24, ink, 700, "end"),
      d ? "#0b1220" : "#fff",
    );
  },
  checkoutPhone: () =>
    picture(
      375,
      812,
      text(24, 70, "Checkout", 28, "#111827", 700) +
        [0, 1, 2]
          .map(
            (i) =>
              text(
                24,
                118 + i * 88,
                ["Email", "Delivery address", "Card number"][i]!,
                14,
                "#4b5563",
              ) + box(24, 128 + i * 88, 327, 46, "#fff", 8, `stroke="#d1d5db"`),
          )
          .join("") +
        box(24, 390, 327, 150, "#f8fafc", 12) +
        text(44, 430, "Your order", 17, "#111827", 700) +
        text(44, 505, "Total", 16) +
        text(331, 505, "$124", 20, "#111827", 700, "end") +
        box(24, 720, 327, 54, "#0f766e", 10) +
        text(187, 754, "Pay now", 18, "#fff", 700, "middle"),
    ),
  onboarding: () =>
    picture(
      375,
      812,
      box(0, 0, 375, 430, "#ede9fe", 0) +
        `<circle cx="187" cy="215" r="96" fill="#8b5cf6"/><circle cx="240" cy="160" r="34" fill="#fbbf24"/>` +
        text(187, 500, "Your first order", 28, "#111827", 700, "middle") +
        text(187, 540, "Tell us your size and we", 17, "#4b5563", 400, "middle") +
        text(187, 564, "pick what fits.", 17, "#4b5563", 400, "middle") +
        box(24, 700, 327, 54, "#7c3aed", 27) +
        text(187, 734, "Get started", 18, "#fff", 700, "middle"),
    ),
  settings: () =>
    picture(
      1280,
      800,
      nav() +
        box(0, 64, 260, 736, "#f9fafb", 0) +
        ["Profile", "Addresses", "Payment", "Language", "Email"]
          .map(
            (s, i) =>
              (i === 3 ? box(20, 96 + i * 52, 220, 40, "#d1fae5", 8) : "") +
              text(40, 122 + i * 52, s, 17, i === 3 ? "#065f46" : "#374151", i === 3 ? 700 : 400),
          )
          .join("") +
        text(320, 140, "Account settings", 34, "#111827", 700) +
        [0, 1, 2, 3]
          .map(
            (i) =>
              box(320, 180 + i * 116, 880, 96, "#fff", 12, `stroke="#e5e7eb"`) +
              text(
                350,
                222 + i * 116,
                ["Display language", "Time zone", "Order updates", "Newsletter"][i]!,
                18,
                "#111827",
                700,
              ) +
              text(
                350,
                250 + i * 116,
                [
                  "The language of the shop and of our emails",
                  "Used for delivery times",
                  "When your order moves",
                  "Once a month",
                ][i]!,
                15,
                "#6b7280",
              ) +
              box(1110, 212 + i * 116, 56, 30, i % 2 ? "#d1d5db" : "#0f766e", 15),
          )
          .join(""),
    ),
  pricing: () =>
    picture(
      1280,
      800,
      nav() +
        text(640, 160, "Plans for every shop", 40, "#111827", 700, "middle") +
        text(640, 200, "Change or stop at any time.", 18, "#6b7280", 400, "middle") +
        [0, 1, 2]
          .map(
            (i) =>
              box(120 + i * 360, 250, 320, 440, i === 1 ? "#0f766e" : "#f9fafb", 16) +
              text(
                150 + i * 360,
                306,
                ["Starter", "Studio", "Company"][i]!,
                24,
                i === 1 ? "#fff" : "#111827",
                700,
              ) +
              text(
                150 + i * 360,
                370,
                ["$0", "$29", "$99"][i]!,
                46,
                i === 1 ? "#fff" : "#111827",
                700,
              ) +
              [0, 1, 2, 3]
                .map((j) =>
                  box(
                    150 + i * 360,
                    410 + j * 40,
                    200 - j * 22,
                    10,
                    i === 1 ? "#5eead4" : "#d1d5db",
                    5,
                  ),
                )
                .join("") +
              box(150 + i * 360, 610, 260, 50, i === 1 ? "#fff" : "#111827", 10) +
              text(
                280 + i * 360,
                642,
                "Choose plan",
                17,
                i === 1 ? "#0f766e" : "#fff",
                700,
                "middle",
              ),
          )
          .join(""),
    ),
  button: (d = false) =>
    picture(
      1280,
      720,
      box(420, 200, 440, 88, "#0f766e", 14) +
        text(640, 254, "Pay now", 32, "#fff", 700, "middle") +
        box(420, 320, 440, 88, d ? "#1e293b" : "#fff", 14, `stroke="#94a3b8" stroke-width="2"`) +
        text(640, 374, "Save for later", 32, d ? "#fff" : "#111827", 700, "middle") +
        box(420, 440, 440, 88, "#94a3b8", 14) +
        text(640, 494, "Out of stock", 32, "#fff", 700, "middle"),
      d ? "#0b1220" : "#f8fafc",
    ),
  email: () =>
    picture(
      700,
      900,
      box(50, 0, 600, 900, "#fff", 0) +
        box(50, 0, 600, 200, "#0f766e", 0) +
        text(350, 115, "Your order is on its way", 34, "#fff", 700, "middle") +
        text(90, 270, "Hi Ana,", 22, "#111827", 700) +
        [0, 1, 2, 3]
          .map((i) => box(90, 300 + i * 32, 520 - (i % 3) * 60, 12, "#d1d5db", 6))
          .join("") +
        box(90, 460, 520, 180, "#f3f4f6", 12) +
        box(110, 480, 140, 140, "#fcd34d", 10) +
        text(280, 530, "Linen shirt", 22, "#111827", 700) +
        text(280, 566, "Arrives Thursday", 18, "#4b5563") +
        box(230, 700, 240, 56, "#111827", 28) +
        text(350, 736, "Track order", 20, "#fff", 700, "middle"),
      "#e5e7eb",
    ),
  home: () =>
    picture(
      1280,
      800,
      box(0, 64, 1280, 420, "#fde68a", 0) +
        `<circle cx="980" cy="290" r="150" fill="#f97316"/><rect x="820" y="330" width="330" height="154" fill="#0f766e"/>` +
        nav() +
        text(90, 240, "Made slowly,", 58, "#111827", 700) +
        text(90, 306, "worn for years", 58, "#111827", 700) +
        box(90, 350, 210, 58, "#111827", 29) +
        text(195, 387, "Shop new in", 19, "#fff", 700, "middle") +
        [0, 1, 2, 3]
          .map(
            (i) =>
              box(
                90 + i * 285,
                530,
                255,
                200,
                ["#fecaca", "#bbf7d0", "#bfdbfe", "#ddd6fe"][i]!,
                14,
              ) +
              text(
                90 + i * 285,
                765,
                ["Linen shirt", "Garden mug", "Rain jacket", "Wool scarf"][i]!,
                17,
              ),
          )
          .join(""),
    ),
  tour: () =>
    picture(
      1280,
      720,
      box(0, 0, 1280, 720, "#134e4a", 0) +
        box(180, 80, 920, 500, "#fff", 16) +
        box(180, 80, 200, 500, "#f3f4f6", 16) +
        [0, 1, 2, 3, 4].map((i) => box(210, 130 + i * 44, 130, 12, "#cbd5e1", 6)).join("") +
        text(430, 170, "Create your first list", 32, "#111827", 700) +
        [0, 1, 2]
          .map((i) => box(430, 210 + i * 90, 620, 70, "#f9fafb", 10, `stroke="#e5e7eb"`))
          .join("") +
        `<path d="M820 420l0 60 15-14 11 26 12-5-11-25 20-1z" fill="#111827" stroke="#fff" stroke-width="3"/>` +
        box(400, 616, 480, 56, "#000", 8, `opacity=".7"`) +
        text(640, 652, "Press New list to begin", 24, "#fff", 700, "middle"),
    ),
  promo: () =>
    picture(
      720,
      1280,
      `<rect width="720" height="1280" fill="#be123c"/><circle cx="360" cy="520" r="230" fill="#fb7185"/><rect x="250" y="380" width="220" height="330" rx="30" fill="#fff1f2"/>` +
        text(360, 200, "WINTER SALE", 72, "#fff", 700, "middle") +
        text(360, 900, "Up to 40% off", 56, "#fff", 700, "middle") +
        box(180, 1000, 360, 90, "#fff", 45) +
        text(360, 1057, "Shop now", 36, "#be123c", 700, "middle"),
    ),
  returns: () =>
    picture(
      1280,
      720,
      box(0, 0, 1280, 720, "#dbeafe", 0) +
        box(420, 200, 440, 300, "#d6a35c", 10) +
        box(600, 200, 80, 300, "#b98542", 0) +
        text(640, 130, "How to send something back", 42, "#1e3a8a", 700, "middle") +
        box(380, 610, 520, 56, "#000", 8, `opacity=".7"`) +
        text(640, 646, "Put the label on the box", 24, "#fff", 700, "middle"),
    ),
};
