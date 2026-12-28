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
import type { GuidelineSource } from "@/packages/guidelines/linking-notion-pages/guideline-source";

import type { Guideline } from "./guideline";

export const notionSource: GuidelineSource = {
  url: "https://www.notion.so/acme/Tone-of-voice",
  title: "Tone of voice",
  checkedAt: "2026-10-10T00:00:00Z",
  errorCode: null,
  incomplete: false,
};

export function exampleGuideline(overrides: Partial<Guideline> = {}): Guideline {
  return {
    id: "brand",
    title: "Brand voice",
    filename: "brand-voice.md",
    contentType: "text/markdown",
    byteSize: 1204,
    characterCount: 1204,
    truncated: false,
    locales: [],
    isGlobal: true,
    mandatory: false,
    status: "ready",
    errorCode: null,
    content: "# Brand voice\n\nKeep product names in English.\n\nUse sentence case for buttons.",
    ...overrides,
  };
}
