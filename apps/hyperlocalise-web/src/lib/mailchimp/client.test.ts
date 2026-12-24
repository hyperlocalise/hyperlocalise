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
import { describe, expect, it } from "vite-plus/test";

import {
  createMailchimpClient,
  formatMailchimpApiErrorBody,
  mailchimpCampaignCreateSettings,
} from "./client";

describe("formatMailchimpApiErrorBody", () => {
  it("reads Mailchimp detail and field errors", () => {
    expect(
      formatMailchimpApiErrorBody(
        JSON.stringify({
          title: "Invalid Resource",
          detail: "The resource submitted could not be validated.",
          errors: [
            { field: "settings.reply_to", message: "Please provide a valid email address." },
          ],
        }),
        400,
      ),
    ).toBe(
      "The resource submitted could not be validated. (settings.reply_to: Please provide a valid email address.)",
    );
  });

  it("falls back to status when the body is empty", () => {
    expect(formatMailchimpApiErrorBody("", 403)).toBe("Mailchimp API 403");
  });
});

describe("mailchimpCampaignCreateSettings", () => {
  it("fills empty subject and from name so Mailchimp does not reject the create", () => {
    expect(
      mailchimpCampaignCreateSettings({
        listId: " list-1 ",
        title: "Bright Up Your Space [th]",
        subjectLine: "",
        fromName: "",
        replyTo: "hello@example.com",
      }),
    ).toEqual({
      listId: "list-1",
      title: "Bright Up Your Space [th]",
      subjectLine: "Bright Up Your Space [th]",
      previewText: "",
      fromName: "Bright Up Your Space [th]",
      replyTo: "hello@example.com",
    });
  });
});

describe("createMailchimpClient", () => {
  /** A client whose calls get these answers, one after the other. */
  function clientWithAnswers(...answers: Array<{ status: number; body?: unknown }>) {
    const methods: string[] = [];
    const client = createMailchimpClient({
      accessToken: "token",
      baseUrl: "https://us21.api.mailchimp.test/3.0",
      retryDelayMs: 0,
      fetchImpl: async (_url, init) => {
        methods.push(init?.method ?? "GET");
        const { status, body = {} } = answers.shift()!;
        return new Response(JSON.stringify(body), { status });
      },
    });
    return { client, methods };
  }
  const campaign = {
    listId: "list",
    title: "Sale [fr-FR]",
    subjectLine: "Soldes",
    fromName: "Ferry",
    replyTo: "a@b.test",
  };

  it("tries again when Mailchimp is busy or has an error", async () => {
    const { client, methods } = clientWithAnswers(
      { status: 429 },
      { status: 503 },
      { status: 200, body: { html: "<p>Hi</p>" } },
    );
    await expect(client.getCampaignContent("1")).resolves.toEqual({ html: "<p>Hi</p>" });
    expect(methods).toHaveLength(3);
  });

  it("never makes a campaign twice after an error", async () => {
    const { client, methods } = clientWithAnswers({ status: 429 }, { status: 500 });
    await expect(client.createCampaign(campaign)).rejects.toThrow();
    expect(methods).toEqual(["POST", "POST"]);
  });

  it("says what to do when Mailchimp no longer accepts the connection", async () => {
    const { client } = clientWithAnswers({ status: 401, body: { title: "API Key Invalid" } });
    await expect(client.getCampaign("1")).rejects.toThrow("Reconnect in Integrations");
  });
});
