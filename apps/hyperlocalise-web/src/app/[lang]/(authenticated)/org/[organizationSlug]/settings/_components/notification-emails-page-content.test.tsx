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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { NOTIFICATION_TYPE_GROUPS } from "@/lib/notifications/notification-choices";
import { isNotificationEmailType } from "@/lib/notifications/notification-email-texts";
import { EMAIL_GROUPS } from "@/packages/workspace/writing-emails/email-names";

import { NotificationEmailsPageContent } from "./notification-emails-page-content";

const mocks = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn(), preview: vi.fn(), test: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { notificationEmail: { list: mocks.list, save: mocks.save } };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "notification-emails": { preview: { $post: mocks.preview }, test: { $post: mocks.test } },
        },
      },
    },
  },
}));

const written = {
  type: "job_assigned",
  locale: "all",
  subject: "{{title}} is yours",
  message: "",
  revision: 3,
  updatedAt: "2026-12-24T00:00:00.000Z",
};

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

async function openEmail() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" messages={{}}>
        <NotificationEmailsPageContent organizationSlug="acme" userEmail="maya@example.com" />
      </IntlProvider>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Edit Task assigned" }));
  return { user, sheet: within(await screen.findByRole("dialog", { name: "Task assigned" })) };
}

describe("NotificationEmailsPageContent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.list.mockResolvedValue({ notificationEmails: [written] });
    mocks.preview.mockImplementation(async () =>
      answer({ preview: { subject: "Yours", standardSubject: "Ours", html: "<p>Hi</p>" } }),
    );
  });

  it("lists every email that can be in a workspace's own words, once", () => {
    const listed = EMAIL_GROUPS.flatMap(({ types }) => [...types]);
    const writable = Object.keys(NOTIFICATION_TYPE_GROUPS).filter(isNotificationEmailType);
    expect(listed.toSorted()).toEqual(writable.toSorted());
  });

  it("goes back to our words by saving blank ones over the revision people saw", async () => {
    const { user, sheet } = await openEmail();
    mocks.save.mockResolvedValue({ notificationEmail: { ...written, subject: "", revision: 4 } });
    await user.click(sheet.getByRole("button", { name: "Use our words" }));
    await user.click(sheet.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith(
        "acme",
        { type: "job_assigned", locale: "all" },
        { subject: "", message: "", expectedRevision: 3 },
      ),
    );
    // The list no longer says that the email is in the workspace's words.
    await waitFor(() =>
      expect(screen.queryByText("Every language", { selector: "li *" })).toBeNull(),
    );
  });

  it("offers what someone else saved meanwhile", async () => {
    const { user, sheet } = await openEmail();
    mocks.save.mockRejectedValue(
      new GoSvcClientError({ status: 409, code: "notification_email_changed", message: "Changed" }),
    );
    mocks.list.mockResolvedValue({
      notificationEmails: [{ ...written, subject: "Theirs", revision: 4 }],
    });
    await user.click(sheet.getByRole("button", { name: "Use our words" }));
    await user.click(sheet.getByRole("button", { name: "Save" }));
    await user.click(await sheet.findByRole("button", { name: "Show their words" }));
    await waitFor(() =>
      expect(sheet.getByRole("textbox", { name: "Subject" })).toHaveTextContent("Theirs"),
    );
  });

  it("sends the draft as a test, and says why when it can't", async () => {
    const { user, sheet } = await openEmail();
    mocks.test.mockResolvedValue(
      answer({ error: "email_not_configured", message: "Email is not set up." }, 503),
    );
    await user.click(sheet.getByRole("button", { name: "Send me a test" }));
    expect(await sheet.findByRole("alert")).toHaveTextContent("Email is not set up.");
    expect(mocks.test).toHaveBeenCalledWith({
      param: { organizationSlug: "acme" },
      json: { type: "job_assigned", locale: "all", subject: written.subject, message: "" },
    });
  });
});
