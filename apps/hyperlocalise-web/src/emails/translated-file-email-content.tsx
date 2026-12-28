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
import { render } from "@react-email/render";

import { EMAIL_IMAGES_PATH } from "@/lib/brand/brand-assets";
import { env } from "@/lib/env";
import { SITE_URL } from "@/lib/seo/site-url";

import {
  TranslatedFileEmail,
  translatedFileText,
  UntranslatedFileEmail,
  untranslatedFileText,
  type TranslatedFileEmailProps,
  type UntranslatedFileEmailProps,
} from "./translated-file-email";

function imagesUrl() {
  return `${(env.HYPERLOCALISE_PUBLIC_APP_URL ?? SITE_URL).replace(/\/$/, "")}${EMAIL_IMAGES_PATH}`;
}

export async function translatedFileEmail(input: Omit<TranslatedFileEmailProps, "imagesUrl">) {
  return {
    text: translatedFileText(input),
    html: await render(<TranslatedFileEmail {...input} imagesUrl={imagesUrl()} />),
  };
}

export async function untranslatedFileEmail(input: Omit<UntranslatedFileEmailProps, "imagesUrl">) {
  return {
    text: untranslatedFileText(input),
    html: await render(<UntranslatedFileEmail {...input} imagesUrl={imagesUrl()} />),
  };
}
