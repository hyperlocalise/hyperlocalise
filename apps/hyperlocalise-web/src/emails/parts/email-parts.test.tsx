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
import { existsSync } from "node:fs";
import path from "node:path";

import { render } from "@react-email/render";
import { describe, expect, it } from "vite-plus/test";

import { EMAIL_IMAGES_PATH } from "@/lib/brand/brand-assets";
import { COMMON_LOCALES, getLocaleFlagEmoji } from "@/lib/i18n/locales";

import { EMAIL_ICONS } from "./email-icons";
import { EmailFacts, EmailFrame, EmailLanguage, EmailQuote } from "./email-parts";

const imagesUrl = "https://app.example/images/email";
const isDrawn = (file: string) =>
  existsSync(path.join(process.cwd(), "public", EMAIL_IMAGES_PATH, file));

describe("email parts", () => {
  it("has a picture of the logo and of every icon", () => {
    const files = ["logo", ...Object.keys(EMAIL_ICONS)].map((name) => `${name}.png`);
    expect(files.filter((file) => !isDrawn(file))).toEqual([]);
  });

  it("has a picture of every flag it asks for", async () => {
    for (const locale of COMMON_LOCALES) {
      const html = await render(
        <EmailLanguage imagesUrl={imagesUrl} locale={locale} readerLocale="en" name={locale} />,
      );
      const flag = /flags\/[^"]+/.exec(html)?.[0];
      expect(Boolean(flag), locale).toBe(getLocaleFlagEmoji(locale) !== null);
      if (flag) expect(isDrawn(flag), flag).toBe(true);
    }
  });

  it("starts on the right in a language that does", async () => {
    const html = await render(
      <EmailFrame imagesUrl={imagesUrl} locale="ar" preview="" sender="Acme" footer="">
        <EmailFacts locale="ar" facts={[{ label: "اللغة", value: "العربية" }]} />
        <EmailQuote locale="ar">مرحبا</EmailQuote>
      </EmailFrame>,
    );
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("text-align:right");
    expect(html).toContain("border-right:3px");
    expect(html).not.toContain("text-align:left");
  });
});
