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
import { expect, it } from "vite-plus/test";

import type { withPublicHttpFetch } from "@/lib/security/public-http-fetch";

import { checkOtaIntegrationAccess, type OtaIntegration } from "./integration";

const base = "https://cdn.example.com/strings/abc";
const integration: OtaIntegration = {
  baseUrl: "https://cdn.example.com/strings",
  hosted: false,
  publicHash: "abc",
  manifestUrl: `${base}/manifest.json`,
  sequence: 3,
  releasedAt: "2026-12-01T00:00:00.000Z",
  timestamp: 1000,
  format: "json",
  locales: [
    {
      locale: "fr-FR",
      files: ["a", "b", "c"].map((name) => ({
        path: `/content/fr-FR/${name}.json`,
        url: `${base}/content/fr-FR/${name}.json`,
      })),
    },
  ],
};

function manifest(timestamp: number) {
  return Response.json(
    {
      schema_version: 1,
      format: "json",
      files: ["/a.json"],
      languages: ["fr-FR"],
      language_mapping: {},
      timestamp,
      content: { "fr-FR": ["/content/fr-FR/a.json"] },
    },
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );
}

function serve(answers: Record<string, () => Response>) {
  const requested: string[] = [];
  const publicFetch = (async (url, _init, handler) => {
    requested.push(url);
    const answer = answers[new URL(url).pathname.split("/").at(-1)!];
    if (!answer) {
      throw new Error("connection refused");
    }
    return handler(answer());
  }) as typeof withPublicHttpFetch;
  return { publicFetch, requested };
}

it("reports each file as an app would find it", async () => {
  const { publicFetch, requested } = serve({
    "manifest.json": () => manifest(1000),
    "a.json": () => new Response("{}"),
    "b.json": () => new Response(null, { status: 403 }),
  });
  const { results } = await checkOtaIntegrationAccess(integration, "fr-FR", publicFetch);
  expect(results.map(({ status, allowsBrowsers }) => [status, allowsBrowsers])).toEqual([
    ["ok", true],
    ["ok", false],
    ["denied", false],
    ["unreachable", false],
  ]);
  expect(requested[1]).toBe(`${base}/content/fr-FR/a.json?t=1000`);
});

it("tells an older manifest from the live one, and a missing file from a refused one", async () => {
  const { publicFetch } = serve({
    "manifest.json": () => manifest(900),
    "a.json": () => new Response(null, { status: 404 }),
    "b.json": () => new Response(null, { status: 500 }),
    "c.json": () => new Response("{}"),
  });
  const { results } = await checkOtaIntegrationAccess(integration, "fr-FR", publicFetch);
  expect(results.map((result) => result.status)).toEqual([
    "outdated",
    "not_found",
    "http_error",
    "ok",
  ]);
});
