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

import { NotionClient, notionRichText } from "./client";

type Answer = { status?: number; body?: unknown; headers?: Record<string, string> };

/** A client whose requests get these answers in turn. */
function clientWith(answers: Answer[]) {
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const waits: number[] = [];
  const fetchImpl = async (url: string, init: RequestInit = {}) => {
    requests.push({ url, init });
    const answer = answers.shift();
    if (!answer) throw new Error("no more answers");
    const { status = 200, body = {}, headers } = answer;
    return new Response(body instanceof Uint8Array ? body.slice() : JSON.stringify(body), {
      status,
      headers,
    });
  };
  const client = new NotionClient({
    accessToken: "secret",
    fetchImpl: fetchImpl as typeof fetch,
    sleep: async (ms) => {
      waits.push(ms);
    },
  });
  return { client, requests, waits };
}

const PAGE = "11111111-1111-1111-1111-111111111111";

describe("NotionClient", () => {
  it("reads a row with the properties asked for", async () => {
    const { client, requests } = clientWith([
      {
        body: {
          id: PAGE.replaceAll("-", ""),
          url: "https://www.notion.so/x",
          last_edited_time: "2026-12-24T10:00:00.000Z",
          parent: { type: "data_source_id", data_source_id: PAGE },
          properties: { Name: { id: "title", type: "title", title: [{ plain_text: " Green\n" }] } },
        },
      },
    ]);
    expect(await client.getPage(PAGE, ["title", "%3Aab"])).toMatchObject({
      id: PAGE,
      title: "Green",
      dataSourceId: PAGE,
      trashed: false,
    });
    expect(requests[0]!.url).toBe(
      `https://api.notion.com/v1/pages/${PAGE}?filter_properties=title&filter_properties=%253Aab`,
    );
  });

  it("waits as long as Notion asks, and sends a write again only when nothing was done", async () => {
    const busy = clientWith([{ status: 429, headers: { "retry-after": "7" } }, { body: {} }]);
    await busy.client.updateProperties(PAGE, {});
    expect(busy.waits).toEqual([7000]);

    const broken = clientWith([{ status: 502 }, { body: {} }]);
    await expect(broken.client.updateProperties(PAGE, {})).rejects.toMatchObject({
      code: "notion_unavailable",
    });
    expect(broken.requests).toHaveLength(1);
  });

  it("tells a page that is gone from an account that must connect again", async () => {
    const { client } = clientWith([
      { status: 404 },
      { status: 401 },
      { status: 400, body: { message: "No such column." } },
    ]);
    await expect(client.getPage(PAGE)).rejects.toMatchObject({ code: "notion_not_found" });
    await expect(client.getPage(PAGE)).rejects.toMatchObject({
      code: "notion_needs_reauthorization",
    });
    await expect(client.getPage(PAGE)).rejects.toMatchObject({
      code: "notion_refused",
      message: "No such column.",
    });
  });

  it("reads the parts that Notion left out of a long page", async () => {
    const { client } = clientWith([
      { body: { markdown: "One", truncated: true, unknown_block_ids: ["a", "b"] } },
      { body: { markdown: "Two" } },
      { status: 404 },
    ]);
    expect(await client.getMarkdown(PAGE)).toEqual({ markdown: "One\n\nTwo", complete: false });
  });

  it("copies a file without giving the access token to the place that stores it", async () => {
    const { client, requests } = clientWith([
      { body: new Uint8Array([1, 2]), headers: { "content-type": "image/png" } },
      { body: { id: "upload" } },
      {},
    ]);
    const address = "https://prod-files-secure.s3.us-west-2.amazonaws.com/a/My%20box.png?X-Amz=1";
    expect(await client.copyFile(address)).toBe("upload");
    expect(requests[0]).toMatchObject({ url: address });
    expect(requests[0]!.init.headers).toBeUndefined();
    expect(JSON.parse(requests[1]!.init.body as string)).toEqual({
      mode: "single_part",
      filename: "My box.png",
      content_type: "image/png",
    });
  });

  it("tries a download again, and takes a file name that can't be decoded", async () => {
    const { client, requests, waits } = clientWith([
      { status: 503 },
      { body: new Uint8Array([1]) },
      { body: { id: "upload" } },
      {},
    ]);
    expect(await client.copyFile("https://files.test/100%.png")).toBe("upload");
    expect(waits).toEqual([1000]);
    expect(JSON.parse(requests[2]!.init.body as string)).toMatchObject({ filename: "100%.png" });

    // No more answers: the file's address can't be reached.
    await expect(client.copyFile("https://files.test/a")).rejects.toMatchObject({
      code: "notion_unavailable",
    });
  });

  it("does not copy a file that is gone or too large", async () => {
    const { client, requests } = clientWith([
      { status: 403 },
      { headers: { "content-length": String(30 * 1024 * 1024) } },
      { body: new Uint8Array(21 * 1024 * 1024) },
    ]);
    expect(await client.copyFile("https://files.test/a")).toBeNull();
    expect(await client.copyFile("https://files.test/b")).toBeNull();
    expect(await client.copyFile("https://files.test/without-size")).toBeNull();
    expect(requests).toHaveLength(3);
  });
});

it("cuts long text into parts, and never inside a character", () => {
  const parts = notionRichText("🍵".repeat(1500)).map(({ text }) => text.content);
  expect(parts.map((part) => Array.from(part).length)).toEqual([1000, 500]);
  expect(notionRichText("")).toEqual([]);
});
