import { afterEach, expect, test, vi } from "vite-plus/test";

import { HyperlocaliseClient, type ApiError } from "./client";

type Call = { method: string; path: string; body: unknown };

/** Answers requests in order of the first route that fits. */
function serve(routes: Record<string, unknown>) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const path = input.replace("https://api.test", "");
    const isJson = typeof init.body === "string";
    calls.push({ method, path, body: isJson ? JSON.parse(init.body as string) : init.body });
    const route = Object.entries(routes).find(([name]) => `${method} ${path}`.startsWith(name));
    const [status, body] = (route?.[1] ?? [404, { error: "not_found" }]) as [number, unknown];
    return new Response(JSON.stringify(body), { status });
  });
  return calls;
}

const client = () => new HyperlocaliseClient("key", "https://api.test");
const upload = { url: "https://bucket.test/file", method: "PUT", headers: { "X-A": ["1"] } };
const image = { blob: new Blob(["x"], { type: "image/png" }), width: 10, height: 10 };
const screenshot = {
  projectId: "p",
  branch: "",
  name: "Account",
  fileName: "account.png",
  image,
  markers: [{ key: "pay", marker: { left: 1, top: 1, width: 1, height: 1 } }],
  updateExisting: true,
};

afterEach(() => vi.unstubAllGlobals());

test("asks for a file's strings without sending the page's text", async () => {
  const row = { id: "1", key: "pay", sourceText: "Pay", filePath: "en.json" };
  const calls = serve({
    "POST /v1/projects/p/strings/search": [200, { strings: [row], pagination: { total: 1 } }],
  });
  const { strings } = await client().strings("p", "main", { filePath: "en.json", tag: "" });
  expect(strings).toEqual([{ id: "1", key: "pay", text: "Pay", filePath: "en.json" }]);
  expect(calls[0]!.body).toEqual({
    limit: 1000,
    offset: 0,
    branch: "main",
    filePath: "en.json",
  });
});

test("sends a bundle to the branch and passes on why one was refused", async () => {
  const problem = { code: "asset_missing", message: "x.png is missing" };
  const calls = serve({
    "POST /v1/projects/p/previews": [
      422,
      { error: "visual_context_bundle_invalid", message: "Bad", details: { problems: [problem] } },
    ],
  });
  const error = await client()
    .sendPreview("p", "release", new Uint8Array([1]))
    .catch((cause: ApiError) => cause);
  expect(error).toMatchObject({ status: 422, message: "Bad", problems: [problem] });
  expect(calls[0]!.path).toBe(
    "/v1/projects/p/previews?sourceInstance=browser-extension&branch=release",
  );
});

test("updates the screenshot with the same name on the same branch", async () => {
  const calls = serve({
    "GET /v1/projects/p/screenshots?": [
      200,
      {
        screenshots: [
          { id: "other", branch: "release" },
          { id: "main", branch: null },
        ],
      },
    ],
    "POST /v1/projects/p/screenshots/main/replacement/r1/finalize": [200, {}],
    "POST /v1/projects/p/screenshots/main/replacement": [
      201,
      { replacement: { id: "r1", filename: "account.png" }, upload },
    ],
    "POST /v1/projects/p/screenshots/main/markers": [200, {}],
    "PUT https://bucket.test/file": [200, {}],
  });
  expect(await client().sendScreenshot(screenshot)).toEqual({
    screenshotId: "main",
    updated: true,
  });
  expect(calls.at(-1)!.body).toEqual({ markers: screenshot.markers });
  expect(calls.at(-2)!.body).toEqual({ filename: "account.png", relocate: false });
});

test("adds a screenshot when none has the name", async () => {
  const calls = serve({
    "GET /v1/projects/p/screenshots?": [200, { screenshots: [] }],
    "POST /v1/projects/p/screenshots/new/finalize": [200, {}],
    "POST /v1/projects/p/screenshots": [201, { screenshot: { id: "new" }, upload }],
    "PUT https://bucket.test/file": [200, {}],
  });
  expect(await client().sendScreenshot(screenshot)).toEqual({
    screenshotId: "new",
    updated: false,
  });
  expect(calls.map(({ method }) => method)).toEqual(["GET", "POST", "PUT", "POST"]);
  expect(calls[1]!.body).toMatchObject({ name: "Account", width: 10, byteSize: 1 });
});

test("says what a refused key needs", async () => {
  serve({ "GET /v1/projects": [403, { error: "forbidden" }] });
  await expect(client().projects()).rejects.toThrow(/read and write strings/);
});

test("loads the translations of the strings on the page, and no other copy of them", async () => {
  const translation = { stringId: "1", text: "Payer", status: "approved", updatedAt: "now" };
  const calls = serve({
    "GET /v1/projects/p/translations": [
      200,
      {
        translations: [translation, { ...translation, stringId: "copy-on-a-branch" }],
        pagination: { total: 2 },
      },
    ],
  });
  const strings = [
    { id: "1", key: "pay", text: "Pay", filePath: null },
    { id: "2", key: "long".repeat(1_500), text: "Long", filePath: null },
  ];
  const found = await client().translations("p", "fr-FR", strings);
  expect([...found.keys()]).toEqual(["1"]);
  // A long key gets an address of its own.
  expect(calls).toHaveLength(2);
  expect(calls[0]!.path).toBe(
    "/v1/projects/p/translations?locale=fr-FR&key=pay&limit=100&offset=0",
  );
});

test("tells a missing translation from a failure", async () => {
  serve({ "GET /v1/projects/p/strings/1": [404, { error: "not_found" }] });
  expect(await client().translation("p", "1", "fr-FR")).toBeNull();
  serve({ "GET /v1/projects/p/strings/1": [503, { error: "service_unavailable" }] });
  await expect(client().translation("p", "1", "fr-FR")).rejects.toMatchObject({ status: 503 });
});
