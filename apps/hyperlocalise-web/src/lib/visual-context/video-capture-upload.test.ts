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
import { stubUploadRequests } from "@/test/mocks/stub-upload-requests";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { ok } from "@/lib/primitives/result/results";
import type { ProjectCapture } from "@/packages/screenshots/describing-screenshots/capture";

import {
  isVideoCaptureFile,
  uploadVideoCapture,
  VIDEO_CAPTURE_MAX_BYTES,
  videoScreenId,
} from "./video-capture-upload";

const file = new File(["video bytes"], "Sign-up Tour.mp4", { type: "video/mp4" });

const existing: ProjectCapture = {
  id: "capture-1",
  source: "api",
  sourceInstance: "ci",
  screenId: "signup",
  locale: "en-GB",
  viewport: { width: 1280, height: 720 },
  variant: "dark",
  title: "Sign up",
  branchName: null,
  inherited: false,
  createdAt: "2026-12-18T00:00:00Z",
  updatedAt: "2026-12-18T00:00:00Z",
  createdBy: null,
  latest: null,
  failure: null,
};

function setup(input: { status?: string; finalize?: () => Promise<unknown> } = {}) {
  const register = vi.fn(async (..._args: unknown[]) => ({
    capture: { id: "capture-1" },
    revision: { id: "revision-1", revision: 1, status: input.status ?? "upload_pending" },
    unresolved: [],
    upload:
      input.status === "ready"
        ? undefined
        : { url: "https://storage.test/put", method: "PUT", headers: {} },
  }));
  const finalize = vi.fn(input.finalize ?? (async () => ({})));
  const put = vi.fn(async () => new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", put);
  const client = {
    cat: { registerVisualContextRevision: register, finalizeVisualContextRevision: finalize },
  } as unknown as GoSvcClient;
  const upload = (overrides: Partial<Parameters<typeof uploadVideoCapture>[0]> = {}) =>
    uploadVideoCapture({
      client,
      organizationSlug: "acme",
      projectId: "p1",
      file,
      locale: "en-US",
      readVideo: async () => ok({ durationMs: 4000, width: 1280, height: 720, poster: "anBn" }),
      ...overrides,
    });
  return { register, finalize, put, upload };
}

afterEach(() => vi.unstubAllGlobals());

describe("isVideoCaptureFile", () => {
  it("accepts MP4 only", () => {
    expect(isVideoCaptureFile(file)).toBe(true);
    expect(isVideoCaptureFile(new File([], "TOUR.MP4"))).toBe(true);
    expect(isVideoCaptureFile(new File([], "tour.webm", { type: "video/webm" }))).toBe(false);
  });
});

describe("uploadVideoCapture", () => {
  it("registers, uploads and finalizes a new recording with its poster", async () => {
    const { register, finalize, put, upload } = setup();
    expect(await upload({ branch: "release" })).toMatchObject({
      ok: true,
      value: { captureId: "capture-1", revisionId: "revision-1" },
    });
    expect(register.mock.calls[0]?.[2]).toMatchObject({
      source: "upload",
      screenId: expect.stringMatching(/^sign-up-tour-[0-9a-f]{8}$/),
      locale: "en-US",
      title: "Sign-up Tour",
      viewport: { width: 1280, height: 720 },
      asset: { mediaType: "video", contentType: "video/mp4", durationMs: 4000 },
    });
    expect(register.mock.calls[0]?.[3]).toEqual({ branch: "release" });
    expect(put).toHaveBeenCalledOnce();
    expect(finalize).toHaveBeenCalledWith("acme", "p1", "revision-1", expect.anything(), {
      poster: "anBn",
    });
  });

  it("reports the bytes as they leave", async () => {
    const { put, upload } = setup();
    stubUploadRequests();
    const onSent = vi.fn();
    expect(await upload({ onSent })).toMatchObject({ ok: true });
    expect(onSent).toHaveBeenLastCalledWith(file.size, file.size);
    expect(put).not.toHaveBeenCalled();
  });

  it("keeps the identity of the capture it replaces", async () => {
    const { register, upload } = setup();
    await upload({ replace: existing });
    expect(register.mock.calls[0]?.[2]).toMatchObject({
      source: "api",
      sourceInstance: "ci",
      screenId: "signup",
      locale: "en-GB",
      variant: "dark",
    });
  });

  it("refuses a replacement of another size before uploading", async () => {
    const { register, upload } = setup();
    const replace = { ...existing, viewport: { width: 375, height: 812 } };
    expect(await upload({ replace })).toMatchObject({ error: { code: "video_size_mismatch" } });
    expect(register).not.toHaveBeenCalled();
  });

  it("refuses a file over the limit without reading it", async () => {
    const { upload } = setup();
    const big = new File(["x"], "big.mp4");
    Object.defineProperty(big, "size", { value: VIDEO_CAPTURE_MAX_BYTES + 1 });
    expect(await upload({ file: big })).toMatchObject({ error: { code: "video_too_large" } });
  });

  it("does not upload bytes that are already live", async () => {
    const { finalize, put, upload } = setup({ status: "ready" });
    expect(await upload()).toMatchObject({ ok: true });
    expect(put).not.toHaveBeenCalled();
    expect(finalize).not.toHaveBeenCalled();
  });

  it("returns the problems go-svc found", async () => {
    const problems = [{ code: "video_codec_unsupported", message: "Use H.264." }];
    const { upload } = setup({
      finalize: async () => {
        throw new GoSvcClientError({
          status: 422,
          code: "visual_context_video_invalid",
          message: "refused",
          details: { problems },
        });
      },
    });
    expect(await upload()).toMatchObject({ error: { code: "video_invalid", problems } });
  });
});

describe("videoScreenId", () => {
  it("keeps names in other scripts and falls back when none is left", () => {
    expect(videoScreenId(new File([], "登録 フロー.mp4"), "abcdef0123")).toBe(
      "登録-フロー-abcdef01",
    );
    expect(videoScreenId(new File([], "***.mp4"), "abcdef0123")).toBe("video-abcdef01");
  });
});
