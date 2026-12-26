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
import { contentEditorSegmentsFixture } from "./content-editor.fixture";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

const [base] = contentEditorSegmentsFixture;

function row(index: number, overrides: Partial<ContentEditorSegment>): ContentEditorSegment {
  return {
    ...base,
    id: `worst-${String(index).padStart(4, "0")}`,
    index,
    status: "pending",
    isHidden: undefined,
    isLocked: undefined,
    maxLength: undefined,
    ...overrides,
  };
}

/**
 * Real data the grid meets that the demo strings never show: Android-length keys from deep
 * folders, a one-letter key, an empty and a one-character translation, a hashed HTML key,
 * a translation far over its limit, diacritics, and hidden or locked strings.
 */
export const contentEditorWorstCaseSegments: ContentEditorSegment[] = [
  row(1, {
    key: "com.northwind.industries.holdings.onboarding.workspace_invitation.accept_button.label_when_invited_by_admin",
    sourcePath:
      "packages/mobile/android/app/src/main/res/values/strings_onboarding_workspace_invitations.xml",
    sourceText: "Accept invitation and join the workspace",
    targetText: "Einladung annehmen und dem Arbeitsbereich der Organisation beitreten",
    // Rows show the first tag as the string type, then comment and issue counts.
    tags: ["transactional-email-footer"],
  }),
  row(2, { key: "a", sourceText: "OK", targetText: "", tags: [] }),
  row(3, { key: "units.minute.short", sourceText: "m", targetText: "p", status: "reviewed" }),
  row(4, {
    key: "html.9f86d081884c7d65.12#srx.3",
    sourcePath: "docs/guides/getting-started/installing-the-command-line-tool.html",
    sourceText: "Your trial ends on {date}.",
    targetText:
      "Thời gian dùng thử của bạn sẽ kết thúc vào ngày {date}. Hãy nâng cấp gói để tiếp tục sử dụng tất cả tính năng nâng cao mà không bị gián đoạn.",
    maxLength: 80,
  }),
  row(5, {
    key: "billing.invoice.download",
    sourceText: "Download invoice",
    targetText: "Tải hóa đơn",
    isHidden: true,
    isLocked: true,
    status: "reviewed",
  }),
];

export const contentEditorOneSegment: ContentEditorSegment[] = [
  row(1, { key: "a", sourceText: "OK", targetText: "" }),
];

/** One page more than "Select all loaded" ever had to tick in the demo. */
export const contentEditorManySegments: ContentEditorSegment[] = Array.from(
  { length: 1284 },
  (_, offset) =>
    row(offset + 1, {
      key: `settings.notifications.channel_${offset + 1}.label`,
      sourceText: `Notification channel ${offset + 1}`,
      targetText: offset % 3 === 0 ? "" : `Kênh thông báo ${offset + 1}`,
      status: offset % 4 === 0 ? "reviewed" : "pending",
      isHidden: offset % 7 === 0 ? true : undefined,
    }),
);
