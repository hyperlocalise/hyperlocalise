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
/**
 * Draws the pictures of our emails into public/images/email: the logo, the icons in
 * src/emails/parts/email-icons.ts and a flag for every country. Mail apps don't show our icon
 * components, and Windows has no flag emoji, so both have to be pictures.
 *
 *   vp run generate:email-images
 *
 * It uses Playwright's Chromium, or the one at PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.
 */
/* oxlint-disable hyperlocalise/no-raw-html -- A page that is only photographed. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as phosphor from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";
import { chromium } from "playwright";
import { renderToStaticMarkup } from "react-dom/server";

import * as statusIcons from "../src/components/ui/status-icons";
import {
  EMAIL_ICONS,
  EMAIL_TONES,
  toneOfIcon,
  type EmailIcon,
} from "../src/emails/parts/email-icons";

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public");
const outDir = path.join(publicDir, "images/email");

const dataUrl = (file: string, type: string) =>
  `data:${type};base64,${readFileSync(path.join(publicDir, file)).toString("base64")}`;

function iconTile(name: EmailIcon) {
  const { pale, strong } = EMAIL_TONES[toneOfIcon(name)];
  const Glyph = ({ ...phosphor, ...statusIcons } as unknown as Record<string, Icon>)[
    EMAIL_ICONS[name]
  ]!;
  return (
    <div className="tile" id={name} style={{ background: pale, color: strong }}>
      <Glyph size={22} />
    </div>
  );
}

/** Every pair of letters the font draws as one flag. */
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const pairs = LETTERS.flatMap((first) => LETTERS.map((second) => first + second));
const flagOf = (region: string) =>
  String.fromCodePoint(...region.split("").map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
const page = await browser.newPage({ deviceScaleFactor: 2 });
await page.setContent(
  `<style>
    @font-face { font-family: Flags; src: url(${dataUrl("fonts/twemoji-country-flags.woff2", "font/woff2")}) }
    body { margin: 0; background: transparent }
    .tile { width: 40px; height: 40px; border-radius: 99px; display: flex; align-items: center; justify-content: center }
    .logo { width: 32px; height: 32px; border-radius: 8px; background: #fff }
    .logo img { display: block; width: 32px }
    .flag { display: inline-block; margin: 8px; font: 20px/20px Flags }
  </style>` +
    renderToStaticMarkup(
      <>
        <div className="logo" id="logo">
          <img alt="" src={dataUrl("images/logo/logomark-light-mode.svg", "image/svg+xml")} />
        </div>
        {(Object.keys(EMAIL_ICONS) as EmailIcon[]).map((name) => (
          <div key={name}>{iconTile(name)}</div>
        ))}
        {pairs.map((region) => (
          <div key={region}>
            <span className="flag" id={`flag-${region}`}>
              {flagOf(region)}
            </span>
          </div>
        ))}
      </>,
    ),
);
await page.evaluate(() => document.fonts.load("20px Flags", "🇫🇷"));
await page.evaluate(() => document.fonts.ready);

mkdirSync(path.join(outDir, "flags"), { recursive: true });
const draw = async (id: string, file: string) =>
  writeFileSync(
    path.join(outDir, file),
    await page.locator(`[id="${id}"]`).screenshot({ omitBackground: true }),
  );
await draw("logo", "logo.png");
for (const name of Object.keys(EMAIL_ICONS)) await draw(name, `${name}.png`);

// A pair without a flag stays two letters, so it is wider.
const widthOf = async (region: string) =>
  (await page.locator(`[id="flag-${region}"]`).boundingBox())!.width;
const flagWidth = await widthOf("FR");
let flags = 0;
for (const region of pairs) {
  if ((await widthOf(region)) > flagWidth) continue;
  await draw(`flag-${region}`, `flags/${region.toLowerCase()}.png`);
  flags += 1;
}
await browser.close();
console.info(`Drew the logo, ${Object.keys(EMAIL_ICONS).length} icons and ${flags} flags.`);
