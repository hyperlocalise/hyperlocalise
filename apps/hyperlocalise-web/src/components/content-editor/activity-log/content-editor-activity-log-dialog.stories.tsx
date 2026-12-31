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
import { http, HttpResponse } from "msw";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { createPlanLimitsMswHandlers } from "@/components/billing/plan-limits-msw-handlers";
import type { CatActivityLogItem } from "@/lib/go-svc/go-svc-cat-activity.types";

import { ContentEditorActivityLogDialog } from "./content-editor-activity-log-dialog";

function entry(
  id: string,
  eventType: string,
  createdAt: string,
  displayName: string,
  rest: Partial<CatActivityLogItem> = {},
): CatActivityLogItem {
  const file =
    "apps/customer-facing-billing-and-payments/src/locales/northwind-industries-holdings/checkout.json";
  return {
    id,
    eventType,
    createdAt,
    ...rest,
    payload: { fileName: file, name: file, sourcePath: file, segmentId: id, ...rest.payload },
    actor: { credentialId: null, displayName, kind: "user", userId: `user-${displayName}` },
    target: { displayName: file, href: null, kind: "string_segment" },
  };
}

const PAY = { key: "checkout.pay", sourceText: "Pay {amount}" };

const ENTRIES = [
  entry(
    "a1",
    "string_segment_approved",
    "2026-12-08T09:12:00Z",
    "Aleksandra Wiśniewska-Kowalczyk",
    { payload: { targetLocale: "de-DE" }, string: PAY },
  ),
  entry("a2", "string_segment_commented", "2026-12-08T08:40:00Z", "Jo", { string: PAY }),
  entry("a3", "string_segment_translation_updated", "2026-12-07T16:03:00Z", "Jo", {
    payload: { targetLocale: "de-DE", nextStatus: "needs_review" },
    string: PAY,
    textChange: { before: "Zahlen {amount}", after: "{amount} bezahlen" },
  }),
  entry("a4", "file_uploaded", "2026-12-01T10:00:00Z", "Aleksandra Wiśniewska-Kowalczyk", {
    fileVersion: {
      storedFileId: "file-1",
      uploadSurface: "files_page",
      commitSha: null,
      ingestState: "ingested",
      isCurrent: true,
      changes: { added: 4, changed: 2, removed: 1 },
    },
  }),
];

/** As the server does: only the chosen kinds of change. Nobody has reviewed QA here. */
const handlers = [
  http.get("*/activity-logs", ({ request }) => {
    const types = new URL(request.url).searchParams.get("eventTypes")?.split(",");
    return HttpResponse.json({
      activityLogs: ENTRIES.filter(({ eventType }) => !types || types.includes(eventType)),
      nextCursor: types ? null : "next",
    });
  }),
];

const meta = {
  title: "CAT/Activity Log Dialog",
  component: ContentEditorActivityLogDialog,
  parameters: { layout: "fullscreen", msw: { handlers } },
  args: {
    open: true,
    onOpenChange: fn(),
    organizationSlug: "acme",
    projectId: "project_website",
    sourcePath: "locales/en.json",
  },
} satisfies Meta<typeof ContentEditorActivityLogDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async () => {
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/approved the translation/)).toBeVisible());
  },
};

/** The plan shows a week, and the file has older changes. */
export const LimitedByPlan: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/activity-logs", () =>
          HttpResponse.json({
            activityLogs: ENTRIES,
            nextCursor: null,
            historyDays: 7,
            olderHidden: true,
          }),
        ),
        ...createPlanLimitsMswHandlers(),
      ],
    },
  },
  play: async () => {
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() =>
      expect(dialog.getByText("Your plan shows the last 7 days of activity")).toBeVisible(),
    );
  },
};

export const DownloadFails: Story = {
  parameters: {
    msw: {
      handlers: [
        ...handlers,
        http.get("*/files/:fileId/download-url", () => new HttpResponse(null, { status: 404 })),
      ],
    },
  },
  play: async () => {
    const dialog = within(await within(document.body).findByRole("dialog"));
    await userEvent.click(await dialog.findByRole("button", { name: "Download this version" }));
    await waitFor(() => expect(dialog.getByText("Couldn't download this version")).toBeVisible());
  },
};

export const NothingMatches: Story = {
  play: async () => {
    const body = within(document.body);
    const dialog = within(await body.findByRole("dialog"));
    await dialog.findByText(/approved the translation/);
    await userEvent.click(dialog.getByRole("combobox", { name: "Change" }));
    await userEvent.click(await body.findByRole("option", { name: "QA reviews" }));
    await userEvent.click(await dialog.findByRole("button", { name: "Clear filters" }));
    await expect(await dialog.findByText(/approved the translation/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("combobox", { name: "Change" }));
    await userEvent.click(await body.findByRole("option", { name: "QA reviews" }));
    await expect(await dialog.findByText("No activity matches your filters")).toBeInTheDocument();
  },
};
