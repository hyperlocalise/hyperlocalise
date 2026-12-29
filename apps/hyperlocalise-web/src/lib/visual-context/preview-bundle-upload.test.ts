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
import JSZip from "jszip";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { isErr, isOk } from "@/lib/primitives/result/results";
import type { ProjectCapture } from "@/packages/screenshots/describing-screenshots/capture";

import { parsePreviewBundleManifest } from "./preview-bundle-manifest";
import {
  MANUAL_CAPTURE_SOURCE_INSTANCE,
  previewBundleIdentity,
  previewBundleSourceInstance,
  readPreviewBundleManifest,
  uploadPreviewBundle,
} from "./preview-bundle-upload";

const manifest = {
  format: "hlpreview",
  version: 1,
  source: { type: "storybook", screenId: "button--primary", title: "Button" },
  locale: "en-US",
  direction: "ltr",
  viewport: { width: 375, height: 640 },
  nodes: [
    { id: "a", key: "cta" },
    { id: "b", key: "save", sourcePath: "locales/web.json" },
  ],
};

async function bundleFile(content: unknown = manifest, name = "button.hlpreview.zip") {
  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify(content));
  zip.file("index.html", "<!DOCTYPE html><html><body></body></html>");
  const bytes = await zip.generateAsync({ type: "arraybuffer" });
  return new File([bytes], name, { type: "application/zip" });
}

function capture(overrides: Partial<ProjectCapture> = {}): ProjectCapture {
  return {
    id: "capture-1",
    source: "storybook",
    sourceInstance: "https://storybook.example.com",
    screenId: "button--primary",
    locale: "en-US",
    viewport: { width: 375, height: 640 },
    variant: "default",
    title: "Button",
    branchName: null,
    inherited: false,
    createdAt: "2026-12-18T00:00:00Z",
    updatedAt: "2026-12-18T00:00:00Z",
    createdBy: null,
    latest: null,
    failure: null,
    ...overrides,
  };
}

function fakeClient(
  finalize: () => Promise<unknown> = async () => ({ revision: {}, warnings: [] }),
) {
  const register = vi.fn(async () => ({
    capture: { id: "capture-1", screenId: "button--primary", title: "Button" },
    revision: { id: "revision-2", revision: 2, status: "upload_pending" },
    unresolved: [],
    upload: {
      url: "https://storage.test/put",
      method: "PUT",
      headers: { "Content-Type": ["application/zip"], "Content-Length": ["1"] },
      expiresAt: "",
    },
  }));
  const client = {
    cat: {
      registerVisualContextRevision: register,
      finalizeVisualContextRevision: vi.fn(finalize),
    },
  } as unknown as GoSvcClient;
  return { client, register };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parsePreviewBundleManifest", () => {
  it("keeps the fields the upload and the preview need", () => {
    expect(parsePreviewBundleManifest(manifest)).toEqual({
      source: { type: "storybook", screenId: "button--primary", title: "Button" },
      locale: "en-US",
      direction: "ltr",
      viewport: { width: 375, height: 640 },
      nodes: [
        { id: "a", key: "cta" },
        { id: "b", key: "save", sourcePath: "locales/web.json" },
      ],
    });
  });

  it("refuses a manifest without a screen, locale, viewport or nodes", () => {
    expect(parsePreviewBundleManifest({ ...manifest, locale: "" })).toBeNull();
    expect(
      parsePreviewBundleManifest({ ...manifest, viewport: { width: 0, height: 1 } }),
    ).toBeNull();
    expect(parsePreviewBundleManifest({ ...manifest, nodes: [{ id: 1 }] })).toBeNull();
    expect(parsePreviewBundleManifest({ ...manifest, source: { type: "html" } })).toBeNull();
    expect(parsePreviewBundleManifest(null)).toBeNull();
  });
});

describe("readPreviewBundleManifest", () => {
  it("reads the manifest from the archive", async () => {
    const read = await readPreviewBundleManifest(await bundleFile());
    expect(isOk(read) && read.value.source.screenId).toBe("button--primary");
  });

  it("reports a file that is not a bundle", async () => {
    const read = await readPreviewBundleManifest(new File(["<html>"], "page.html"));
    expect(isErr(read) && read.error).toEqual({ code: "not_a_bundle" });
    const invalid = await readPreviewBundleManifest(await bundleFile({ format: "hlpreview" }));
    expect(isErr(invalid) && invalid.error).toEqual({ code: "manifest_invalid" });
  });
});

describe("previewBundleSourceInstance", () => {
  const identity = previewBundleIdentity(parsePreviewBundleManifest(manifest)!);

  it("updates the capture with the same screen, locale, viewport and variant", () => {
    expect(
      previewBundleSourceInstance(identity, [
        capture({ id: "desktop", viewport: { width: 1280, height: 800 }, sourceInstance: "other" }),
        capture(),
      ]),
    ).toBe("https://storybook.example.com");
  });

  it("adds a manual capture when none or several sources match", () => {
    expect(previewBundleSourceInstance(identity, [])).toBe(MANUAL_CAPTURE_SOURCE_INSTANCE);
    expect(previewBundleSourceInstance(identity, [capture({ variant: "dark" })])).toBe(
      MANUAL_CAPTURE_SOURCE_INSTANCE,
    );
    expect(
      previewBundleSourceInstance(identity, [capture(), capture({ id: "2", sourceInstance: "b" })]),
    ).toBe(MANUAL_CAPTURE_SOURCE_INSTANCE);
  });
});

describe("uploadPreviewBundle", () => {
  it("registers the nodes, uploads the bytes and finalizes", async () => {
    const put = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", put);
    const { client, register } = fakeClient();
    const file = await bundleFile();
    // The page's list can hide the capture, so the upload asks for the screen's captures.
    const findCaptures = vi.fn(async () => [capture()]);
    const result = await uploadPreviewBundle({
      client,
      organizationSlug: "acme",
      projectId: "project_1",
      file,
      findCaptures,
      branch: "feature",
    });
    expect(isOk(result) && result.value.revisionId).toBe("revision-2");
    expect(register).toHaveBeenCalledWith(
      "acme",
      "project_1",
      expect.objectContaining({
        source: "storybook",
        sourceInstance: "https://storybook.example.com",
        screenId: "button--primary",
        variant: "default",
        asset: expect.objectContaining({ mediaType: "html", byteSize: file.size }),
        occurrences: [
          { key: "cta", nodeId: "a" },
          { key: "save", nodeId: "b", sourcePath: "locales/web.json" },
        ],
      }),
      { branch: "feature" },
      expect.anything(),
    );
    expect(findCaptures).toHaveBeenCalledWith("button--primary", undefined);
    expect(put).toHaveBeenCalledOnce();
    const headers = (put.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Headers;
    expect(headers.get("content-type")).toBe("application/zip");
    expect(headers.has("content-length")).toBe(false);
  });

  it("refuses to replace a capture with a bundle of another screen", async () => {
    const { client, register } = fakeClient();
    const result = await uploadPreviewBundle({
      client,
      organizationSlug: "acme",
      projectId: "project_1",
      file: await bundleFile(),
      findCaptures: async () => [],
      replace: capture({ viewport: { width: 1280, height: 800 } }),
    });
    expect(isErr(result) && result.error).toEqual({ code: "capture_mismatch" });
    expect(register).not.toHaveBeenCalled();
  });

  it("returns the problems of a refused bundle", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 200 })),
    );
    const problems = [{ code: "resource_missing", path: "index.html", message: "missing" }];
    const { client } = fakeClient(async () => {
      throw new GoSvcClientError({
        code: "visual_context_bundle_invalid",
        message: "invalid",
        status: 422,
        details: { problems },
      });
    });
    const result = await uploadPreviewBundle({
      client,
      organizationSlug: "acme",
      projectId: "project_1",
      file: await bundleFile(),
      findCaptures: async () => [],
    });
    expect(isErr(result) && result.error).toEqual({ code: "bundle_invalid", problems });
  });
});
