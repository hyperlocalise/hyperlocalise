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
import "dotenv/config";

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { regenerateImageFromAttachment } = vi.hoisted(() => ({
  regenerateImageFromAttachment: vi.fn(),
}));

const dnsMock = vi.hoisted(() => ({
  lookup: vi.fn(),
}));

const undiciMock = vi.hoisted(() => ({
  fetch: vi.fn(),
  close: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  lookup: dnsMock.lookup,
}));

vi.mock("undici", () => ({
  Agent: vi.fn(function Agent() {
    return { close: undiciMock.close };
  }),
  fetch: undiciMock.fetch,
}));

vi.mock("@/lib/agents/image-generation", () => ({
  regenerateImageFromAttachment,
}));

const { extractImageText } = vi.hoisted(() => ({
  extractImageText: vi.fn(),
}));

vi.mock("@/lib/agents/image-text-extraction", () => ({
  extractImageText,
}));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { ManagedAiCreditAccessError } from "@/lib/billing/managed-ai-credit";
import { db, schema } from "@/lib/database/client";
import { err, isErr, isOk } from "@/lib/primitives/result/results";
import { MAX_PUBLIC_HTTP_RESPONSE_BYTES } from "@/lib/security/public-http-fetch";

import { createStoredFile, sha256Hex } from "@/lib/file-storage/records";

import {
  editAndStoreImageVariant,
  ensureImageVariantsForSourceFile,
  fetchImageBytesFromUrl,
  localizeAndStoreImageVariant,
  readStoredImageText,
  replaceImageVariantBytes,
} from "./image-variant-service";

const projectFixture = createProjectTestFixture();
const { cleanup, createStoredProjectFixture } = projectFixture;

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  vi.clearAllMocks();
  dnsMock.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  undiciMock.close.mockResolvedValue(undefined);
  regenerateImageFromAttachment.mockResolvedValue({
    image: Buffer.from("localized-image"),
    mimeType: "image/png",
  });
});

afterEach(async () => {
  await cleanup();
});

describe("fetchImageBytesFromUrl", () => {
  it("returns image bytes with a normalized content type and URL filename", async () => {
    undiciMock.fetch.mockResolvedValue(
      new Response(Buffer.from("source-image"), {
        status: 200,
        headers: { "content-type": "image/png; charset=binary" },
      }),
    );

    const result = await fetchImageBytesFromUrl("https://cdn.example.com/assets/hero.png?v=1");

    expect(undiciMock.fetch).toHaveBeenCalledWith(
      "https://cdn.example.com/assets/hero.png?v=1",
      expect.objectContaining({
        method: "GET",
        redirect: "error",
        dispatcher: expect.anything(),
      }),
    );
    expect(isOk(result)).toBe(true);
    if (isErr(result)) {
      throw new Error("expected image fetch to succeed");
    }
    expect(result.value).toEqual({
      content: Buffer.from("source-image"),
      contentType: "image/png",
      filename: "hero.png",
    });
  });

  it("maps non-OK responses to fetch_failed without reading them as images", async () => {
    undiciMock.fetch.mockResolvedValue(
      new Response("bad gateway", {
        status: 502,
        headers: { "content-type": "image/png" },
      }),
    );

    const result = await fetchImageBytesFromUrl("https://cdn.example.com/assets/hero.png");

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected image fetch to fail");
    }
    expect(result.error).toEqual({
      code: "fetch_failed",
      message: "image fetch failed with status 502",
    });
  });

  it("rejects successful responses that are not images", async () => {
    undiciMock.fetch.mockResolvedValue(
      new Response("<html></html>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    );

    const result = await fetchImageBytesFromUrl("https://cdn.example.com/assets/hero.png");

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected non-image response to fail");
    }
    expect(result.error).toEqual({ code: "unsupported_image_response" });
  });

  it("maps fetch failures to fetch_failed", async () => {
    undiciMock.fetch.mockRejectedValue(new Error("network down"));

    const result = await fetchImageBytesFromUrl("https://cdn.example.com/assets/hero.png");

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected fetch error to fail");
    }
    expect(result.error).toEqual({
      code: "fetch_failed",
      message: "network down",
    });
  });

  it("rejects blocked hosts without fetching", async () => {
    const result = await fetchImageBytesFromUrl("http://127.0.0.1/secret.png");

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected blocked host to fail");
    }
    expect(result.error).toEqual({
      code: "fetch_failed",
      message: "URL host is not allowed.",
    });
    expect(undiciMock.fetch).not.toHaveBeenCalled();
  });

  it("rejects hostnames that resolve to restricted addresses", async () => {
    dnsMock.lookup.mockResolvedValue([{ address: "169.254.169.254", family: 4 }]);

    const result = await fetchImageBytesFromUrl("https://rebind.example.com/secret.png");

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected DNS-restricted host to fail");
    }
    expect(result.error).toEqual({
      code: "fetch_failed",
      message: "URL host resolves to a private or restricted address.",
    });
    expect(undiciMock.fetch).not.toHaveBeenCalled();
  });

  it("rejects oversized image bodies", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_PUBLIC_HTTP_RESPONSE_BYTES));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
    });
    undiciMock.fetch.mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { "content-type": "image/png" },
      }),
    );

    const result = await fetchImageBytesFromUrl("https://cdn.example.com/assets/huge.png");

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected oversized image to fail");
    }
    expect(result.error).toEqual({
      code: "fetch_failed",
      message: `Response too large (exceeds ${MAX_PUBLIC_HTTP_RESPONSE_BYTES} byte limit)`,
    });
  });
});

describe("image variant version-branch isolation", () => {
  async function insertSourceFile(input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    branchName: string;
  }) {
    const [row] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        branchName: input.branchName,
      })
      .returning({ id: schema.repositorySourceFiles.id });
    if (!row) {
      throw new Error("expected source file");
    }
    return row;
  }

  it("does not rebind or overwrite a main-bound variant from a clone file id", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const mainFile = await insertSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      branchName: "main",
    });
    const cloneFile = await insertSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      branchName: "feature-checkout",
    });
    const previous = await createStoredFile({
      organizationId: organization.id,
      projectId: project.id,
      role: "output",
      sourceKind: "job_output",
      filename: "hero.fr-FR.png",
      contentType: "image/png",
      content: Buffer.from("main-localized"),
      metadata: {},
    });
    const [variant] = await db
      .insert(schema.projectImageVariants)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: mainFile.id,
        sourcePath: "assets/hero.png",
        targetLocale: "fr-FR",
        status: "needs_review",
        provenance: "agent",
        storedFileId: previous.id,
      })
      .returning();

    const localized = await localizeAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      sourceUrl: "https://cdn.example.com/assets/hero.png",
      repositorySourceFileId: cloneFile.id,
      provenance: "agent",
    });
    expect(isErr(localized)).toBe(true);
    if (isOk(localized)) {
      throw new Error("expected clone localize to conflict with the main variant");
    }
    expect(localized.error).toEqual({ code: "variant_branch_conflict" });
    expect(regenerateImageFromAttachment).not.toHaveBeenCalled();

    const replaced = await replaceImageVariantBytes({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      content: Buffer.from("clone-upload"),
      contentType: "image/png",
      filename: "hero-clone.png",
      repositorySourceFileId: cloneFile.id,
    });
    expect(isErr(replaced)).toBe(true);
    if (isOk(replaced)) {
      throw new Error("expected clone upload to conflict with the main variant");
    }
    expect(replaced.error).toEqual({ code: "variant_branch_conflict" });

    await ensureImageVariantsForSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      repositorySourceFileId: cloneFile.id,
      targetLocales: ["fr-FR"],
    });

    const [storedVariant] = await db
      .select()
      .from(schema.projectImageVariants)
      .where(eq(schema.projectImageVariants.id, variant.id))
      .limit(1);
    expect(storedVariant).toMatchObject({
      repositorySourceFileId: mainFile.id,
      storedFileId: previous.id,
      status: "needs_review",
    });
  });
});

describe("image variant approved locks", () => {
  it("does not localize over an approved variant unless forced", async () => {
    const { organization, project } = await createStoredProjectFixture();
    await db.insert(schema.projectImageVariants).values({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      status: "approved",
      provenance: "manual",
    });

    const result = await localizeAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      sourceUrl: "https://cdn.example.com/assets/hero.png",
      provenance: "agent",
    });

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected approved variant to remain locked");
    }
    expect(result.error).toEqual({ code: "approved_locked" });
    expect(undiciMock.fetch).not.toHaveBeenCalled();
    expect(regenerateImageFromAttachment).not.toHaveBeenCalled();
  });

  it("keeps an approval made while the image was being generated", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const [variant] = await db
      .insert(schema.projectImageVariants)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "assets/hero.png",
        targetLocale: "fr-FR",
        status: "needs_review",
        provenance: "manual",
      })
      .returning();
    undiciMock.fetch.mockResolvedValue(
      new Response(Buffer.from("source"), {
        status: 200,
        headers: { "content-type": "image/png" },
      }),
    );
    regenerateImageFromAttachment.mockImplementationOnce(async () => {
      await db
        .update(schema.projectImageVariants)
        .set({ status: "approved" })
        .where(eq(schema.projectImageVariants.id, variant!.id));
      return { image: Buffer.from("localized"), mimeType: "image/png" };
    });

    const result = await localizeAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      sourceUrl: "https://cdn.example.com/assets/hero.png",
      provenance: "agent",
    });

    expect(regenerateImageFromAttachment).toHaveBeenCalledOnce();
    expect(result).toEqual(err({ code: "approved_locked" }));
    const [kept] = await db
      .select()
      .from(schema.projectImageVariants)
      .where(eq(schema.projectImageVariants.id, variant!.id));
    expect(kept).toMatchObject({ status: "approved", storedFileId: null });
  });

  it("keeps an approval made while an uploaded image was being stored", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const [variant] = await db
      .insert(schema.projectImageVariants)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "assets/hero.png",
        targetLocale: "fr-FR",
        status: "needs_review",
        provenance: "manual",
      })
      .returning();

    // The approval is not committed yet, so the upload passes its first check and then waits
    // for this row.
    const upload = await db.transaction(async (tx) => {
      await tx
        .update(schema.projectImageVariants)
        .set({ status: "approved" })
        .where(eq(schema.projectImageVariants.id, variant!.id));
      const pending = replaceImageVariantBytes({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "assets/hero.png",
        targetLocale: "fr-FR",
        content: Buffer.from("upload"),
        contentType: "image/png",
        filename: "hero-fr.png",
      });
      await vi.waitFor(async () => {
        const waiting = await db.$client.query(
          "select 1 from pg_stat_activity where pg_backend_pid() <> pid and wait_event_type = 'Lock' and query ilike '%project_image_variants%'",
        );
        expect(waiting.rows).not.toHaveLength(0);
      }, 5000);
      return { pending };
    });

    expect(await upload.pending).toEqual(err({ code: "approved_locked" }));
    const [kept] = await db
      .select()
      .from(schema.projectImageVariants)
      .where(eq(schema.projectImageVariants.id, variant!.id));
    expect(kept).toMatchObject({ status: "approved", storedFileId: null });
  });

  it("does not replace approved variant bytes unless forced", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const [variant] = await db
      .insert(schema.projectImageVariants)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "assets/hero.png",
        targetLocale: "fr-FR",
        status: "approved",
        provenance: "manual",
      })
      .returning();

    const result = await replaceImageVariantBytes({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      content: Buffer.from("manual-upload"),
      contentType: "image/png",
      filename: "hero-fr.png",
    });

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected approved variant to remain locked");
    }
    expect(result.error).toEqual({ code: "approved_locked" });

    const [storedVariant] = await db
      .select()
      .from(schema.projectImageVariants)
      .where(eq(schema.projectImageVariants.id, variant.id))
      .limit(1);
    expect(storedVariant).toMatchObject({
      status: "approved",
      storedFileId: null,
    });
  });
});

describe("saving a file someone else also changed", () => {
  it("refuses a save made from an older file, and keeps the one that is stored", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const save = (content: string, baseStoredFileId?: string | null) =>
      replaceImageVariantBytes({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "docs/guide.adoc",
        targetLocale: "fr-FR",
        content: Buffer.from(content),
        contentType: "text/asciidoc",
        filename: "guide.adoc",
        baseStoredFileId,
      });
    const saved = async (...input: Parameters<typeof save>) => {
      const result = await save(...input);
      if (isErr(result)) throw new Error(`expected the save to work: ${result.error.code}`);
      return result.value.storedFileId;
    };

    const first = await saved("= Un", null);
    const refused = await save("= Deux", null);
    expect(isErr(refused) && refused.error).toEqual({
      code: "stale_base",
      currentStoredFileId: first,
    });

    // The same text is not a conflict.
    const same = await saved("= Un", null);
    const second = await saved("= Deux", same);
    expect(isErr(await save("= Trois", same))).toBe(true);

    // An older client, or a job, does not say what it started from.
    const [variant] = await db
      .select()
      .from(schema.projectImageVariants)
      .where(eq(schema.projectImageVariants.projectId, project.id));
    expect(variant?.storedFileId).toBe(second);
    expect(await saved("= Trois")).not.toBe(second);
  });
});

describe("image variant generation billing", () => {
  async function localizeFromFetchedUrl(input: { force?: boolean } = {}) {
    const { organization, project } = await createStoredProjectFixture();
    undiciMock.fetch.mockResolvedValue(
      new Response(Buffer.from("source-image"), {
        status: 200,
        headers: { "content-type": "image/png" },
      }),
    );

    const result = await localizeAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      sourceUrl: "https://cdn.example.com/assets/hero.png",
      provenance: "agent",
      force: input.force,
    });

    return { organization, project, result };
  }

  it("maps generation availability errors to ai_credit_unavailable", async () => {
    regenerateImageFromAttachment.mockRejectedValue(
      new ManagedAiCreditAccessError({
        code: "ai_credit_pricing_not_configured",
        surface: "image",
      }),
    );

    const { result } = await localizeFromFetchedUrl();

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected image generation to fail when credit is unavailable");
    }
    expect(result.error).toEqual({
      code: "ai_credit_unavailable",
      message: "AI credit pricing is not configured for image",
    });
  });

  it("uses a unique attempt key for every generation, including unforced regenerations", async () => {
    regenerateImageFromAttachment.mockRejectedValue(new Error("stop after key check"));

    const first = await localizeFromFetchedUrl();
    const firstKey = vi.mocked(regenerateImageFromAttachment).mock.calls[0]?.[3]?.operationKey;
    expect(firstKey).toMatch(
      new RegExp(
        `^image-localization:variant:${first.project.id}:assets/hero\\.png:fr-FR:attempt:[0-9a-f-]{36}$`,
      ),
    );

    regenerateImageFromAttachment.mockClear();
    const second = await localizeFromFetchedUrl();
    const secondKey = vi.mocked(regenerateImageFromAttachment).mock.calls[0]?.[3]?.operationKey;
    expect(secondKey).toMatch(
      new RegExp(
        `^image-localization:variant:${second.project.id}:assets/hero\\.png:fr-FR:attempt:[0-9a-f-]{36}$`,
      ),
    );
    expect(firstKey).not.toBe(secondKey);
  });
});

describe("image variant generation cancellation", () => {
  it("does not replace the variant when the request is aborted during generation", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const [variant] = await db
      .insert(schema.projectImageVariants)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "assets/hero.png",
        targetLocale: "fr-FR",
        status: "draft",
        provenance: "manual",
      })
      .returning();
    undiciMock.fetch.mockResolvedValue(
      new Response(Buffer.from("source-image"), {
        status: 200,
        headers: { "content-type": "image/png" },
      }),
    );
    const abort = new AbortController();
    regenerateImageFromAttachment.mockImplementation(async () => {
      abort.abort();
      return { image: Buffer.from("localized-image"), mimeType: "image/png" };
    });

    const result = await localizeAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      sourceUrl: "https://cdn.example.com/assets/hero.png",
      provenance: "agent",
      signal: abort.signal,
    });

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected aborted generation to be discarded");
    }
    expect(result.error).toEqual({ code: "aborted" });
    expect(vi.mocked(regenerateImageFromAttachment).mock.calls[0]?.[4]).toEqual({
      signal: abort.signal,
    });

    const [storedVariant] = await db
      .select()
      .from(schema.projectImageVariants)
      .where(eq(schema.projectImageVariants.id, variant.id))
      .limit(1);
    expect(storedVariant).toMatchObject({ status: "draft", storedFileId: null });
  });
});

describe("image variant edits", () => {
  async function createVariant(status: "needs_review" | "approved") {
    const { organization, project } = await createStoredProjectFixture();
    const previous = await createStoredFile({
      organizationId: organization.id,
      projectId: project.id,
      role: "output",
      sourceKind: "job_output",
      filename: "hero.fr-FR.png",
      contentType: "image/png",
      content: Buffer.from("previous-image"),
      metadata: {},
    });
    const [variant] = await db
      .insert(schema.projectImageVariants)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "assets/hero.png",
        targetLocale: "fr-FR",
        status,
        provenance: "agent",
        storedFileId: previous.id,
      })
      .returning();
    return { organization, project, previous, variant };
  }

  it("sends the erase mask, stores the result and puts the variant back in review", async () => {
    const { organization, project, previous, variant } = await createVariant("needs_review");

    const result = await editAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      request: { kind: "erase" },
      image: Buffer.from("current-image"),
      mask: Buffer.from("mask"),
    });

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) throw new Error("expected the edit to succeed");
    expect(result.value.id).toBe(variant.id);
    expect(result.value.storedFileId).not.toBe(previous.id);
    expect(result.value.status).toBe("needs_review");

    const call = vi.mocked(regenerateImageFromAttachment).mock.calls[0];
    expect(call?.[0]).toEqual(Buffer.from("current-image"));
    expect(call?.[2]).toContain("transparent area of the mask");
    expect(call?.[4]).toMatchObject({ mask: Buffer.from("mask"), transparentBackground: false });
  });

  it("does not send a mask for markup and asks for transparency on remove background", async () => {
    const { organization, project } = await createVariant("needs_review");

    await editAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      request: { kind: "markup", instruction: "Make the price bigger" },
      image: Buffer.from("marked-image"),
      mask: Buffer.from("ignored"),
    });
    await editAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      request: { kind: "removeBackground" },
      image: Buffer.from("current-image"),
    });

    const [markup, removeBackground] = vi.mocked(regenerateImageFromAttachment).mock.calls;
    expect(markup?.[2]).toContain("Make the price bigger");
    expect(markup?.[4]).not.toHaveProperty("mask");
    expect(removeBackground?.[4]).toMatchObject({ transparentBackground: true });
  });

  it("does not edit an approved variant unless forced", async () => {
    const { organization, project, previous } = await createVariant("approved");

    const result = await editAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      request: { kind: "removeBackground" },
      image: Buffer.from("current-image"),
    });

    expect(isErr(result)).toBe(true);
    if (isOk(result)) throw new Error("expected approved variant to remain locked");
    expect(result.error).toEqual({ code: "approved_locked" });
    expect(regenerateImageFromAttachment).not.toHaveBeenCalled();

    const forced = await editAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      request: { kind: "removeBackground" },
      image: Buffer.from("current-image"),
      force: true,
    });
    expect(isOk(forced)).toBe(true);
    if (!isOk(forced)) throw new Error("expected forced edit to succeed");
    expect(forced.value.storedFileId).not.toBe(previous.id);
  });

  it("refuses an edit of an image someone has replaced, before asking for one", async () => {
    const { organization, project, previous } = await createVariant("needs_review");

    const result = await editAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      request: { kind: "removeBackground" },
      image: Buffer.from("older-image"),
      baseStoredFileId: "file_older",
      force: true,
    });

    expect(result).toEqual(err({ code: "stale_base", currentStoredFileId: previous.id }));
    expect(regenerateImageFromAttachment).not.toHaveBeenCalled();
  });

  it.each([
    { change: "replaced", force: true },
    { change: "approved", force: false },
  ] as const)(
    "keeps the image a colleague $change while the edit was running",
    async ({ change, force }) => {
      const { organization, project, previous, variant } = await createVariant("needs_review");
      const theirs = await createStoredFile({
        organizationId: organization.id,
        projectId: project.id,
        role: "output",
        sourceKind: "job_output",
        filename: "hero.fr-FR.png",
        contentType: "image/png",
        content: Buffer.from("their-image"),
        metadata: {},
      });
      const saved =
        change === "replaced"
          ? { storedFileId: theirs.id, status: "needs_review" as const }
          : { storedFileId: previous.id, status: "approved" as const };
      regenerateImageFromAttachment.mockImplementationOnce(async () => {
        await db
          .update(schema.projectImageVariants)
          .set(saved)
          .where(eq(schema.projectImageVariants.id, variant.id));
        return { image: Buffer.from("edited-image"), mimeType: "image/png" };
      });

      const result = await editAndStoreImageVariant({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "assets/hero.png",
        targetLocale: "fr-FR",
        request: { kind: "removeBackground" },
        image: Buffer.from("previous-image"),
        baseStoredFileId: previous.id,
        force,
      });

      expect(result).toEqual(
        change === "replaced"
          ? err({ code: "stale_base", currentStoredFileId: theirs.id })
          : err({ code: "approved_locked" }),
      );
      const [kept] = await db
        .select()
        .from(schema.projectImageVariants)
        .where(eq(schema.projectImageVariants.id, variant.id));
      expect(kept).toMatchObject(saved);
    },
  );

  it("sends numbered comment notes and maps credit failures on the edit path", async () => {
    const { organization, project } = await createVariant("needs_review");

    await editAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      request: { kind: "comment", notes: ["Use the VND price", "", "Drop it"] },
      image: Buffer.from("pinned-image"),
    });

    const commentCall = vi.mocked(regenerateImageFromAttachment).mock.calls[0];
    expect(commentCall?.[2]).toContain("1. Use the VND price");
    expect(commentCall?.[2]).toContain("3. Drop it");
    expect(commentCall?.[2]).not.toContain("2.");
    expect(commentCall?.[4]).not.toHaveProperty("mask");

    regenerateImageFromAttachment.mockRejectedValueOnce(
      new ManagedAiCreditAccessError({
        code: "ai_credit_pricing_not_configured",
        surface: "image",
      }),
    );
    const unavailable = await editAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      request: { kind: "removeBackground" },
      image: Buffer.from("current-image"),
    });
    expect(isErr(unavailable)).toBe(true);
    if (isOk(unavailable)) throw new Error("expected edit credit failure");
    expect(unavailable.error).toEqual({
      code: "ai_credit_unavailable",
      message: "AI credit pricing is not configured for image",
    });
  });

  it("refuses to edit a locale that has no image yet", async () => {
    const { organization, project } = await createStoredProjectFixture();

    const result = await editAndStoreImageVariant({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "assets/hero.png",
      targetLocale: "fr-FR",
      request: { kind: "removeBackground" },
      image: Buffer.from("current-image"),
    });

    expect(isErr(result)).toBe(true);
    if (isOk(result)) throw new Error("expected missing variant to fail");
    expect(result.error).toEqual({ code: "variant_not_found" });
  });
});

describe("readStoredImageText", () => {
  const bounds = { x: 0.1, y: 0.1, width: 0.5, height: 0.2 };

  it("reads reviewed text layers without calling the model", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const content = Buffer.from("source-with-layers");
    const file = await createStoredFile({
      organizationId: organization.id,
      projectId: project.id,
      role: "source",
      sourceKind: "editor_upload",
      filename: "banner.png",
      contentType: "image/png",
      content,
      metadata: {
        imageTextLayers: {
          version: 1,
          sourceHash: await sha256Hex(content),
          revision: crypto.randomUUID(),
          extractedAt: new Date().toISOString(),
          regions: [
            { id: "r1", text: "Trade Futures", bounds, translations: {} },
            { id: "r2", text: "Sign up", bounds, translations: {} },
          ],
        },
      },
    });

    const result = await readStoredImageText({
      organizationId: organization.id,
      projectId: project.id,
      storedFileId: file.id,
    });

    expect(isOk(result) && result.value).toBe("Trade Futures\nSign up");
    expect(extractImageText).not.toHaveBeenCalled();
  });

  it("skips the model when extraction is not allowed and there are no text layers", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const file = await createStoredFile({
      organizationId: organization.id,
      projectId: project.id,
      role: "source",
      sourceKind: "editor_upload",
      filename: "banner.png",
      contentType: "image/png",
      content: Buffer.from("no-layers"),
      metadata: {},
    });

    const result = await readStoredImageText({
      organizationId: organization.id,
      projectId: project.id,
      storedFileId: file.id,
      allowExtraction: false,
    });

    expect(isOk(result) && result.value).toBe("");
    expect(extractImageText).not.toHaveBeenCalled();
  });

  it("extracts text from the pixels when the image has no text layers", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const file = await createStoredFile({
      organizationId: organization.id,
      projectId: project.id,
      role: "output",
      sourceKind: "job_output",
      filename: "banner-fr-fr.png",
      contentType: "image/png",
      content: Buffer.from("localized"),
      metadata: {},
    });
    extractImageText.mockResolvedValue({
      ok: true,
      value: [{ id: "r1", text: "Négociez des Contrats à terme", bounds, translations: {} }],
    });

    const result = await readStoredImageText({
      organizationId: organization.id,
      projectId: project.id,
      storedFileId: file.id,
    });

    expect(isOk(result) && result.value).toBe("Négociez des Contrats à terme");
    expect(extractImageText).toHaveBeenCalledWith(
      expect.objectContaining({ fileId: file.id, contentType: "image/png" }),
    );
  });
});
