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
import { Google_Sans, Google_Sans_Code, Google_Sans_Flex } from "next/font/google";

import { cn } from "@/lib/primitives/cn";

const googleSansFlex = Google_Sans_Flex({
  subsets: ["latin", "latin-ext", "vietnamese"],
  variable: "--font-google-sans-flex",
  // Its fallback, Arial, has Cyrillic, Greek, Arabic and Hebrew letters, and would come before
  // Google Sans. Google Sans brings the same fallback.
  adjustFontFallback: false,
});

const googleSansCode = Google_Sans_Code({
  variable: "--font-google-sans-code",
  subsets: ["latin"],
});

// Has the letters that Google Sans Flex lacks. globals.css puts it second, so browsers download
// only the scripts that a page shows.
const googleSans = Google_Sans({
  subsets: ["arabic", "cyrillic", "devanagari", "greek", "hebrew", "thai"],
  variable: "--font-google-sans",
  preload: false,
});

export function rootHtmlClassName() {
  return cn(
    "antialiased",
    "font-sans",
    googleSansCode.variable,
    googleSansFlex.variable,
    googleSans.variable,
  );
}
