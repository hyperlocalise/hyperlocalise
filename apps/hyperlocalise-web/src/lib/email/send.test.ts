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

import { isErr, isOk } from "@/lib/primitives/result/results";

const mocks = vi.hoisted(() => ({
  resendSend: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: (...args: unknown[]) => mocks.resendSend(...args),
    };
  },
}));

import { sendTransactionalEmail } from "./send";

describe("sendTransactionalEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resendSend.mockResolvedValue({ data: { id: "email_1" }, error: null });
    mocks.fetch.mockResolvedValue({
      ok: true,
      text: async () => "",
    });
    vi.stubGlobal("fetch", mocks.fetch);
  });

  it("sends via Resend", async () => {
    const result = await sendTransactionalEmail({
      provider: "resend",
      apiKey: "re_test",
      from: "notifications@example.com",
      recipients: ["ops@example.com"],
      subject: "Hello",
      message: "Body",
      html: "<p>Body</p>",
    });

    expect(isOk(result)).toBe(true);
    expect(mocks.resendSend).toHaveBeenCalledWith({
      from: "notifications@example.com",
      to: ["ops@example.com"],
      subject: "Hello",
      text: "Body",
      html: "<p>Body</p>",
    });
  });

  it("sends via SendGrid", async () => {
    const result = await sendTransactionalEmail({
      provider: "sendgrid",
      apiKey: "sg_test",
      from: "notifications@example.com",
      recipients: ["ops@example.com", "qa@example.com"],
      subject: "Hello",
      message: "Body",
    });

    expect(isOk(result)).toBe(true);
    expect(mocks.fetch).toHaveBeenCalledWith(
      "https://api.sendgrid.com/v3/mail/send",
      expect.objectContaining({
        method: "POST",
        headers: {
          Authorization: "Bearer sg_test",
          "Content-Type": "application/json",
        },
      }),
    );
  });

  it.each([
    [401, "email_refused"],
    [503, "email_send_failed"],
  ])("tells an email SendGrid refused from one that may be out: %i", async (status, code) => {
    mocks.fetch.mockResolvedValue({ ok: false, status, text: async () => "No" });

    const result = await sendTransactionalEmail({
      provider: "sendgrid",
      apiKey: "sg_test",
      from: "notifications@example.com",
      recipients: ["ops@example.com"],
      subject: "Hello",
      message: "Body",
    });

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe(code);
    }
  });

  it.each([
    [403, "email_refused"],
    [500, "email_send_failed"],
    [null, "email_send_failed"],
  ])("tells an email Resend refused from one that may be out: %s", async (statusCode, code) => {
    mocks.resendSend.mockResolvedValue({ data: null, error: { statusCode, message: "No" } });

    const result = await sendTransactionalEmail({
      provider: "resend",
      apiKey: "re_test",
      from: "notifications@example.com",
      recipients: ["ops@example.com"],
      subject: "Hello",
      message: "Body",
    });

    expect(result).toEqual({ ok: false, error: { code, message: "No" } });
  });
});
