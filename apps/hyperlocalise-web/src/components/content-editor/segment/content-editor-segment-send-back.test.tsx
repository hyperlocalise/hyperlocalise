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
// @vitest-environment happy-dom

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vite-plus/test";

import type { ContentEditorSendBackInput } from "@/packages/content-editor/changing-strings/send-back";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import type { CatSendBackResponse } from "@/lib/go-svc/go-svc-cat-send-back.types";

import { ContentEditorSegmentActionsMenu } from "@/packages/content-editor/changing-strings/string-actions-menu";
import {
  ContentEditorSegmentSendBackProvider,
  isSendBackTarget,
  sentBackMessage,
} from "@/packages/content-editor/changing-strings/send-back";
import { contentEditorSegmentSendBackMessages as messages } from "@/packages/content-editor/changing-strings/send-back.messages";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const translated: ContentEditorSegment = {
  id: "key-1",
  index: 0,
  key: "checkout.cta",
  sourceText: "Buy",
  targetText: "Acheter",
  sourceLocale: "en",
  targetLocale: "fr",
  status: "reviewed",
};

const sentBack: CatSendBackResponse = {
  translation: {
    text: "Acheter",
    externalTranslationId: "translation-1",
    isApproved: false,
    status: "rejected",
  } as CatSendBackResponse["translation"],
  comment: {
    externalCommentId: "comment-1",
    type: "comment",
    status: null,
    text: "Use the longer label.",
  } as CatSendBackResponse["comment"],
  notifiedUserIds: ["translator-1"],
  reopenedJobId: null,
};

function renderMenu({
  enabled,
  segment = translated,
  onSendBack = vi.fn(async (_input: ContentEditorSendBackInput) => sentBack),
}: {
  enabled: boolean;
  segment?: ContentEditorSegment;
  onSendBack?: (input: ContentEditorSendBackInput) => Promise<CatSendBackResponse>;
}) {
  render(
    <IntlProvider locale="en" messages={{}}>
      <ContentEditorSegmentSendBackProvider
        enabled={enabled}
        isPending={false}
        onSendBack={onSendBack}
      >
        <ContentEditorSegmentActionsMenu segment={segment} segmentShareUrl="https://example.test" />
      </ContentEditorSegmentSendBackProvider>
    </IntlProvider>,
  );
  return { onSendBack };
}

describe("isSendBackTarget", () => {
  it("accepts translated text and refuses the rest", () => {
    expect(isSendBackTarget(translated)).toBe(true);
    expect(isSendBackTarget({ ...translated, status: "needs_review" })).toBe(true);
    expect(isSendBackTarget({ ...translated, status: "pending", targetText: "" })).toBe(false);
    expect(isSendBackTarget({ ...translated, targetText: "  " })).toBe(false);
    expect(isSendBackTarget({ ...translated, isLocked: true })).toBe(false);
    expect(isSendBackTarget({ ...translated, contentKind: "image_file" })).toBe(false);
  });
});

describe("sentBackMessage", () => {
  it("says whether the translator was told and their task opened again", () => {
    expect(sentBackMessage(sentBack)).toBe(messages.sentBack);
    expect(sentBackMessage({ notifiedUserIds: ["translator-1"] })).toBe(messages.sentBack);
    expect(sentBackMessage({ ...sentBack, reopenedJobId: "job_1" })).toBe(
      messages.sentBackTaskReopened,
    );
    expect(sentBackMessage({ notifiedUserIds: [], reopenedJobId: null })).toBe(
      messages.sentBackNobodyNotified,
    );
  });
});

describe("Send back in the string menu", () => {
  it("is offered to people who can approve, on a translated string", async () => {
    const user = userEvent.setup();
    renderMenu({ enabled: true });
    await user.click(screen.getByRole("button", { name: "String actions" }));
    expect(await screen.findByRole("menuitem", { name: "Send back to translator…" })).toBeTruthy();
  });

  it("is not offered without approval rights", async () => {
    const user = userEvent.setup();
    renderMenu({ enabled: false });
    await user.click(screen.getByRole("button", { name: "String actions" }));
    await screen.findByRole("menuitem", { name: "Copy link to this string" });
    expect(screen.queryByRole("menuitem", { name: "Send back to translator…" })).toBeNull();
  });

  it("is not offered on an untranslated string", async () => {
    const user = userEvent.setup();
    renderMenu({ enabled: true, segment: { ...translated, status: "pending", targetText: "" } });
    await user.click(screen.getByRole("button", { name: "String actions" }));
    await screen.findByRole("menuitem", { name: "Copy link to this string" });
    expect(screen.queryByRole("menuitem", { name: "Send back to translator…" })).toBeNull();
  });

  it("asks for a reason and sends the string back with it", async () => {
    const user = userEvent.setup();
    const { onSendBack } = renderMenu({ enabled: true });
    await user.click(screen.getByRole("button", { name: "String actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Send back to translator…" }));

    const confirm = await screen.findByRole("button", { name: "Send back" });
    await user.click(confirm);
    expect(screen.getByText("Enter what the translator should change.")).toBeInTheDocument();
    expect(onSendBack).not.toHaveBeenCalled();

    await user.type(screen.getByRole("textbox", { name: "Reason" }), "  Use the longer label.  ");
    await user.click(confirm);

    await waitFor(() =>
      expect(onSendBack).toHaveBeenCalledWith({
        externalStringId: "key-1",
        reason: "Use the longer label.",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("button", { name: "Send back" })).toBeNull());
  });
});

describe("Send back when the translator's task opens again", () => {
  it("says the task is open again", async () => {
    const user = userEvent.setup();
    renderMenu({
      enabled: true,
      onSendBack: vi.fn(async (_input: ContentEditorSendBackInput) => ({
        ...sentBack,
        reopenedJobId: "job_1",
      })),
    });
    await user.click(screen.getByRole("button", { name: "String actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Send back to translator…" }));
    await user.type(screen.getByRole("textbox", { name: "Reason" }), "Use the longer label.");
    await user.click(screen.getByRole("button", { name: "Send back" }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Sent back to the translator, and their job is open again",
        expect.anything(),
      ),
    );
  });
});
