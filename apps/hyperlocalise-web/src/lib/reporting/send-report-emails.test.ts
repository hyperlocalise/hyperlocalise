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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { reportsActivity } from "@/packages/reports/reading-reports/reports.fixture";
import type { DueReportEmail } from "@/lib/go-svc/go-svc-reports-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { sendDueReportEmails } from "./send-report-emails";

const mocks = vi.hoisted(() => ({
  env: {} as Record<string, string | undefined>,
  send: vi.fn(),
  reports: { claimEmails: vi.fn(), finishEmail: vi.fn(), internal: vi.fn(), internalCsv: vi.fn() },
}));

vi.mock("@/lib/env", () => ({ env: mocks.env }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: mocks.send };
  },
}));
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ reports: mocks.reports }),
}));

const due: DueReportEmail = {
  id: "email_1",
  organizationId: "org_1",
  organizationSlug: "acme",
  organizationName: "Acme",
  userId: "user_1",
  email: "mina@example.com",
  report: "activity",
  view: "project=project_web&language=de-DE",
  frequency: "weekly",
  from: "2026-12-14",
  to: "2026-12-20",
  runAt: "2026-12-21T07:00:00Z",
  projectName: "Web app",
};

const run = () => sendDueReportEmails({ signal: new AbortController().signal });
const withSignal = { signal: expect.any(AbortSignal) };
const finished = () => mocks.reports.finishEmail.mock.calls.map(([, outcome]) => outcome);

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(mocks.env, {
    RESEND_API_KEY: "key",
    RESEND_FROM_ADDRESS: "reports@example.com",
    RESEND_FROM_NAME: "Hyperlocalise",
    HYPERLOCALISE_PUBLIC_APP_URL: "https://app.example.com",
  });
  mocks.reports.claimEmails.mockResolvedValueOnce([due]).mockResolvedValue([]);
  mocks.reports.internal.mockResolvedValue({
    kind: "activity",
    stillUpdating: false,
    activity: reportsActivity,
  });
  mocks.reports.internalCsv.mockResolvedValue({ blob: new Blob(["a,b\n1,2\n"]) });
  mocks.send.mockResolvedValue({ data: { id: "sent" }, error: null });
});

describe("sendDueReportEmails", () => {
  it("reads the report as its owner, on the email's days, and sends it with its CSV", async () => {
    await expect(run()).resolves.toMatchObject({ sent: 1, configured: true });

    const body = {
      organizationId: "org_1",
      userId: "user_1",
      query: {
        from: "2026-12-14",
        to: "2026-12-20",
        projectId: "project_web",
        targetLocale: "de-DE",
        step: "translation",
      },
    };
    expect(mocks.reports.internal).toHaveBeenCalledWith("activity", body, withSignal);
    expect(mocks.reports.internalCsv).toHaveBeenCalledWith("activity", body, withSignal);

    const [message, options] = mocks.send.mock.calls[0];
    expect(message).toMatchObject({
      from: "Hyperlocalise <reports@example.com>",
      to: ["mina@example.com"],
      subject: "Activity for Acme: Dec 14, 2026 to Dec 20, 2026",
      attachments: [{ filename: "activity-2026-12-14-to-2026-12-20.csv" }],
    });
    expect(message.attachments[0].content.toString()).toBe("a,b\n1,2\n");
    expect(message.text).toContain(
      "https://app.example.com/org/acme/reports?range=custom&from=2026-12-14&to=2026-12-20&project=project_web&language=de-DE",
    );
    expect(message.text).toContain("#report-emails");
    expect(message.html).toContain("Web app");
    expect(options).toEqual({ idempotencyKey: "report-email/email_1/2026-12-21T07:00:00Z" });
    expect(finished()).toEqual([{ outcome: "sent" }]);
  });

  it("counts weeks from the day its owner chose", async () => {
    mocks.reports.claimEmails
      .mockReset()
      .mockResolvedValueOnce([{ ...due, weekStart: "sunday" }])
      .mockResolvedValue([]);
    await run();
    const [, body] = mocks.reports.internal.mock.calls[0];
    expect(body.query).toMatchObject({ weekStart: "sunday" });
  });

  it("takes nothing while email is not set up, so nothing due is lost", async () => {
    mocks.env.RESEND_API_KEY = undefined;
    await expect(run()).resolves.toMatchObject({ sent: 0, configured: false });
    expect(mocks.reports.claimEmails).not.toHaveBeenCalled();
  });

  it("leaves out a CSV that is too large to attach, and says so", async () => {
    mocks.reports.internalCsv.mockResolvedValue({ blob: { size: 11 * 1024 * 1024 } });
    await run();
    const [message] = mocks.send.mock.calls[0];
    expect(message.attachments).toEqual([]);
    expect(message.text).toContain("too large to attach");
  });

  it("does not widen a report to the workspace when its project is gone", async () => {
    mocks.reports.claimEmails.mockReset();
    mocks.reports.claimEmails
      .mockResolvedValueOnce([{ ...due, projectName: null }])
      .mockResolvedValue([]);
    await run();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(finished()).toEqual([{ outcome: "skipped", error: "project_not_found" }]);
  });

  it.each([
    [403, "forbidden", { outcome: "skipped", error: "forbidden" }],
    [503, "reports_busy", { outcome: "retry", error: "report_unavailable" }],
  ])("settles a read go-svc answers with %i", async (status, code, outcome) => {
    mocks.reports.internal.mockRejectedValue(new GoSvcClientError({ code, message: "No", status }));
    await run();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(finished()).toEqual([outcome]);
  });

  it.each([
    ["rate_limit_exceeded", { outcome: "retry", error: "email_not_sent" }],
    ["validation_error", { outcome: "skipped", error: "email_refused" }],
    // An earlier try was accepted; the figures have changed since.
    ["invalid_idempotent_request", { outcome: "sent" }],
  ])("settles an email answered with %s", async (name, outcome) => {
    mocks.send.mockResolvedValue({ data: null, error: { name, message: "No", statusCode: 400 } });
    await run();
    expect(finished()).toEqual([outcome]);
  });

  it("goes on to the next email when one cannot be settled", async () => {
    mocks.reports.claimEmails.mockReset();
    mocks.reports.claimEmails
      .mockResolvedValueOnce([due, { ...due, id: "email_2" }])
      .mockResolvedValue([]);
    mocks.reports.finishEmail.mockRejectedValueOnce(new Error("down"));
    await expect(run()).resolves.toMatchObject({ sent: 1, failed: 1 });
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it("cuts a stalled read short when its time is up, and hands the email back", async () => {
    const stop = new AbortController();
    mocks.reports.internal.mockImplementation(
      (_kind, _body, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
          stop.abort();
        }),
    );
    await expect(sendDueReportEmails({ signal: stop.signal })).resolves.toMatchObject({ retry: 1 });
    expect(finished()).toEqual([{ outcome: "retry", error: "report_unavailable" }]);
    expect(mocks.reports.finishEmail.mock.calls[0]![2].signal.aborted).toBe(false);
  });

  it("stops taking emails when its time is up", async () => {
    await sendDueReportEmails({ signal: AbortSignal.abort() });
    expect(mocks.reports.claimEmails).not.toHaveBeenCalled();
  });
});
