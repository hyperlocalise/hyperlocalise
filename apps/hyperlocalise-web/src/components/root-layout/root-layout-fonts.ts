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
});

const googleSansCode = Google_Sans_Code({
  variable: "--font-google-sans-code",
  subsets: ["latin"],
});

// Google Sans Flex has no Arabic or Hebrew letters. globals.css uses this only for right-to-left
// text, so browsers download it only when a page shows some.
const googleSans = Google_Sans({
  subsets: ["arabic", "hebrew"],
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
