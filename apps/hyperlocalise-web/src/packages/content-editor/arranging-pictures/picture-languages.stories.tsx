"use client";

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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";

import {
  SAMPLE_IMAGE_SOURCE,
  SAMPLE_IMAGE_TARGET,
} from "@/packages/content-editor/showing-files/media-samples.fixture";
import { PictureLanguageRow, PictureLanguages, PictureOriginalRow } from "./picture-languages";

const made = { kind: "image", src: SAMPLE_IMAGE_TARGET, isCurrent: false, onOpen: fn() } as const;
const notMade = { ...made, src: null };

const meta = {
  title: "Packages/Content editor/Arranging pictures/Picture Languages",
  component: PictureLanguages,
  args: {
    count: 9,
    children: (
      <>
        <PictureOriginalRow {...made} src={SAMPLE_IMAGE_SOURCE} locale="en-US" />
        <PictureLanguageRow {...made} locale="de-DE" state="needsReview" isCurrent />
        <PictureLanguageRow {...made} locale="fr-FR" state="approved" />
        <PictureLanguageRow {...made} locale="ja-JP" state="making" />
        <PictureLanguageRow {...made} locale="es-MX" state="outdated" />
        <PictureLanguageRow {...made} locale="zh-Hant-TW" state="rejected" />
        <PictureLanguageRow {...made} locale="ar" state="draft" />
        <PictureLanguageRow {...notMade} locale="vi-VN" state="missing" />
        <PictureLanguageRow {...notMade} locale="ko-KR" state="loading" />
        <PictureLanguageRow {...notMade} kind="video" locale="pt-BR" state="failed" />
      </>
    ),
  },
  decorators: [
    (Story) => (
      <div className="@container/studio max-w-full">
        <div className="flex max-h-[44rem] max-w-full flex-col border bg-card @5xl/studio:w-60">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof PictureLanguages>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every state that one language's version can have. */
export const EveryState: Story = {};
