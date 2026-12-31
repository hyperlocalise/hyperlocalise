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
import { mkdtemp, rm, writeFile, truncate } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { asc, desc, eq } from "drizzle-orm";
import type { Page, Request } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { fileDropAreaMessages } from "@/components/ui/file-drop-area.messages";
import { fileProgressTextMessages } from "@/components/ui/file-progress-text.messages";
import { formatFileSizeMessages } from "@/components/ui/format-file-size.messages";
import { projectFilesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-page-content.messages";
import { uploadsSignMessages } from "@/packages/files/following-uploads/uploads-sign.messages";
import { filesToUploadMessages } from "@/packages/files/uploading-files/files-to-upload.messages";
import { projectFilesTreeMessages } from "@/packages/files/browsing-files/project-files-tree.messages";
import { MAX_PICKED_FILES } from "@/packages/files/uploading-files/picked-files";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { waitForDone } from "../helpers/done-mark";
import { signInMember } from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { callGoSvc, captureGoSvcAuth, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  addFilesButton,
  fileRow,
  gotoFilesPage,
  openFilesPage,
  openUploadPicker,
  pickUploadFile,
  pickUploadFiles,
  readVersions,
  uploadButton,
  uploadFileInBrowser,
  uploadPickedFiles,
  type UploadFile,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

/** Several uploads, and each import waits for background work. */
const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const MEGABYTE = 1024 * 1024;
/** Of 10 KB each, so the file has about 30 MB. */
const LARGE_FILE_STRINGS = 3_100;
/** Time to read and save that many strings. */
const LARGE_FILE_WORK = { timeout: 240_000, interval: 1_000 };

type Strings = Record<string, string>;

const jsonFile = (name: string, strings: Strings): UploadFile => ({
  name,
  mimeType: "application/json",
  content: `${JSON.stringify(strings, null, 2)}\n`,
});

const CART_STRINGS = { title: "Your cart", pay: "Pay now" };
const DIGEST_STRINGS = { title: "Weekly digest", body: "What changed this week" };
const ALERT_STRINGS = { "alerts.title": "Alerts", "alerts.body": "You have new alerts" };

const CART = jsonFile("cart.json", CART_STRINGS);
const DIGEST: UploadFile = {
  name: "digest.yaml",
  mimeType: "application/yaml",
  content: "title: Weekly digest\nbody: What changed this week\n",
};
const ALERTS: UploadFile = {
  name: "alerts.strings",
  mimeType: "text/plain",
  content: '"alerts.title" = "Alerts";\n"alerts.body" = "You have new alerts";\n',
};
/** The browser's file picker can offer it: "All files" ignores the formats the page asks for. */
const UNSUPPORTED: UploadFile = {
  name: "notes.exe",
  mimeType: "application/octet-stream",
  content: "not a translation file",
};

/** A file as it should be stored: the state of each of its versions, newest first, and its strings. */
const imported = (strings: Strings, versions = ["ingested"]) => ({ versions, strings });

/** Every source file of a project, by path, with its versions and its strings that are not hidden. */
async function readFiles(projectId: string) {
  const {
    repositorySourceFiles: files,
    repositorySourceFileVersions: versions,
    projectTranslationKeys: keys,
  } = schema;
  const [fileRows, versionRows, keyRows] = await Promise.all([
    db
      .select({ id: files.id, path: files.sourcePath })
      .from(files)
      .where(eq(files.projectId, projectId))
      .orderBy(asc(files.sourcePath)),
    db
      .select({ fileId: versions.repositorySourceFileId, state: versions.ingestState })
      .from(versions)
      .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
      .where(eq(files.projectId, projectId))
      .orderBy(desc(versions.createdAt), desc(versions.id)),
    db
      .select({
        fileId: keys.repositorySourceFileId,
        key: keys.key,
        sourceText: keys.sourceText,
        isHidden: keys.isHidden,
      })
      .from(keys)
      .where(eq(keys.projectId, projectId)),
  ]);
  return Object.fromEntries(
    fileRows.map(({ id, path: sourcePath }) => [
      sourcePath,
      {
        versions: versionRows.filter(({ fileId }) => fileId === id).map(({ state }) => state),
        strings: Object.fromEntries(
          keyRows
            .filter(({ fileId, isHidden }) => fileId === id && !isHidden)
            .map(({ key, sourceText }) => [key, sourceText]),
        ),
      },
    ]),
  );
}

/** Waits until the project has exactly these files, each imported. */
async function expectFiles(projectId: string, files: Record<string, ReturnType<typeof imported>>) {
  await vi.waitFor(async () => {
    expect(await readFiles(projectId)).toEqual(files);
  }, BACKGROUND_WORK);
}

/** The files under "Ready to upload". */
function pickedFiles(page: Page) {
  return page.getByRole("listitem").filter({
    has: page.getByRole("button", {
      name: uiPattern(fileDropAreaMessages.removeFile),
    }),
  });
}

/** Waits until exactly these files are under "Ready to upload", and the page counts them. */
async function expectPickedFiles(page: Page, names: string[]) {
  await page
    .getByText(
      uiText(filesToUploadMessages.filesSelected, {
        count: names.length,
        max: MAX_PICKED_FILES,
      }),
      { exact: true },
    )
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await pickedFiles(page).count()).toBe(names.length);
  for (const name of names) {
    expect(await pickedFiles(page).getByText(name, { exact: true }).count(), name).toBe(1);
  }
}

/** The size of a small file, as the page writes it. */
function sizeText({ content }: UploadFile) {
  return uiText(formatFileSizeMessages.byteSize, {
    value: Buffer.byteLength(content),
    unit: uiText(formatFileSizeMessages.unitB),
  });
}

/** Waits until the line of a file, on the page or in the header's card, says this. */
async function expectFileSays(page: Page, { name }: UploadFile, text: string | RegExp) {
  await page
    .getByRole("listitem")
    .filter({ hasText: name })
    .getByText(text)
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** What the line of a file says before its first byte left, and after it was saved. */
const nothingSent = (file: UploadFile) =>
  uiPattern(fileProgressTextMessages.sending, {
    sent: uiText(formatFileSizeMessages.zeroBytes),
    size: sizeText(file),
  });
const uploaded = (file: UploadFile) =>
  uiText(fileProgressTextMessages.done, { size: sizeText(file) });

/** Holds back the upload of one file, before any of it is sent, until `release` is called. */
async function holdUpload(page: Page, { name }: UploadFile) {
  const startsUpload = (url: URL) => url.pathname.endsWith("/uploads");
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(startsUpload, async (route) => {
    const request = route.request();
    if (
      request.method() === "POST" &&
      (request.postDataJSON() as { filename: string }).filename === name
    ) {
      await released;
    }
    // The test may have ended without the upload.
    await route.continue().catch(() => undefined);
  });
  return {
    release,
    async stop() {
      release();
      await page.unroute(startsUpload);
    },
  };
}

/** The badge of a file whose strings could not be read. */
function failedBadge(page: Page, name: string) {
  return fileRow(page, name).getByText(uiText(projectFilesTreeMessages.extractionFailed));
}

/**
 * Uploads the picked files when go-svc must refuse one. Checks its answer, and that the page names
 * the file and gives the reason. `path` is the end of the go-svc route that refuses it.
 */
async function expectUploadRefused(
  page: Page,
  name: string,
  refusal: { path: string; status: number; error: string },
) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "POST" &&
        new URL(candidate.url()).pathname.endsWith(refusal.path) &&
        !candidate.ok(),
      { timeout: UI_TIMEOUT_MS },
    ),
    uploadButton(page).click(),
  ]);
  const body = (await response.json()) as { error: string; message: string };
  expect({ status: response.status(), error: body.error }).toEqual({
    status: refusal.status,
    error: refusal.error,
  });
  await page
    .getByRole("listitem")
    .filter({ hasText: name })
    .getByText(
      uiText(filesToUploadMessages.fileFailedWithReason, {
        reason: body.message.replace(/\.$/, ""),
      }),
    )
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  // The page is done with the upload: the button no longer says "Uploading…".
  await uploadButton(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

describe("uploading several files, and files that cannot be read", () => {
  useE2eBrowser();

  let admin: EmulatorIdentity;
  let project: NativeProjectFixture;

  beforeEach(async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    admin = await loginAsAdmin(page);
    project = await provisionNativeProjectFixture(admin, "Batch uploads E2E");
  }, TEST_TIMEOUT_MS);

  // @journey files.upload
  it(
    "uploads three files of different formats together, each with its strings",
    async () => {
      const page = getE2ePage();
      await gotoFilesPage(page, project);
      await pickUploadFiles(page, [CART, DIGEST, ALERTS]);
      await expectPickedFiles(page, [CART.name, DIGEST.name, ALERTS.name]);
      await uploadPickedFiles(page, [CART.name, DIGEST.name, ALERTS.name]);
      await expectFiles(project.projectId, {
        [CART.name]: imported(CART_STRINGS),
        [DIGEST.name]: imported(DIGEST_STRINGS),
        [ALERTS.name]: imported(ALERT_STRINGS),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.progress
  it(
    "shows how far each of three files is",
    async () => {
      const page = getE2ePage();
      await gotoFilesPage(page, project);
      await pickUploadFiles(page, [CART, DIGEST, ALERTS]);
      await expectPickedFiles(page, [CART.name, DIGEST.name, ALERTS.name]);
      const held = await holdUpload(page, DIGEST);
      try {
        await uploadButton(page).click();
        await expectFileSays(page, CART, uploaded(CART));
        await expectFileSays(page, DIGEST, nothingSent(DIGEST));
        await expectFileSays(
          page,
          ALERTS,
          uiText(fileProgressTextMessages.waiting, { size: sizeText(ALERTS) }),
        );
        held.release();
        await waitForDone(page, projectFilesPageContentMessages.uploadSuccess, { count: 3 });
      } finally {
        await held.stop();
      }
      await expectFiles(project.projectId, {
        [CART.name]: imported(CART_STRINGS),
        [DIGEST.name]: imported(DIGEST_STRINGS),
        [ALERTS.name]: imported(ALERT_STRINGS),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.follow
  it(
    "goes on after the page is left, and the header shows how far it is",
    async () => {
      const page = getE2ePage();
      await gotoFilesPage(page, project);
      await pickUploadFiles(page, [CART, DIGEST]);
      await expectPickedFiles(page, [CART.name, DIGEST.name]);
      const held = await holdUpload(page, DIGEST);
      try {
        await uploadButton(page).click();
        await expectFileSays(page, CART, uploaded(CART));
        // By a link: loading another page would stop the upload.
        await page.locator('a[href$="/projects"]:visible').first().click();
        await page
          .getByRole("button", { name: uiText(uploadsSignMessages.uploading, { count: 2 }) })
          .click();
        await expectFileSays(page, CART, uploaded(CART));
        await expectFileSays(page, DIGEST, nothingSent(DIGEST));
        held.release();
        // The open card keeps the files. Without it, they leave after a few seconds.
        await expectFileSays(page, DIGEST, uploaded(DIGEST));
      } finally {
        await held.stop();
      }
      await page.getByText(uiText(uploadsSignMessages.openFiles), { exact: true }).click();
      for (const { name } of [CART, DIGEST]) {
        await fileRow(page, name).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      await expectFiles(project.projectId, {
        [CART.name]: imported(CART_STRINGS),
        [DIGEST.name]: imported(DIGEST_STRINGS),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.large
  it(
    "imports a file of strings of 30 MB, and refuses larger ones and other large files",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const strings = Object.fromEntries(
        Array.from({ length: LARGE_FILE_STRINGS }, (_, index) => [
          `paragraph.${index}`,
          `Paragraph ${index}. ${"The quick brown fox jumps over the lazy dog. ".repeat(222)}`.trim(),
        ]),
      );
      const content = JSON.stringify(strings);
      expect(Buffer.byteLength(content)).toBeGreaterThan(29 * MEGABYTE);
      const folder = await mkdtemp(path.join(tmpdir(), "e2e-large-upload-"));
      try {
        const large = path.join(folder, "large.json");
        await writeFile(large, content);
        await gotoFilesPage(page, project);
        await (await openUploadPicker(page)).setFiles(large);
        await uploadPickedFiles(page, ["large.json"]);
        await vi.waitFor(async () => {
          const [version] = await readVersions(projectId, "large.json");
          expect(version?.ingestState).toBe("ingested");
        }, LARGE_FILE_WORK);
        expect((await readFiles(projectId))["large.json"]).toEqual(imported(strings));

        for (const [name, bytes] of [
          ["too-large.json", 50 * MEGABYTE + 1],
          ["guide.md", 25 * MEGABYTE + 1],
        ] as const) {
          // Only its size is written, so the file takes no space on the disk.
          const file = path.join(folder, name);
          await writeFile(file, "");
          await truncate(file, bytes);
          await gotoFilesPage(page, project);
          await (await openUploadPicker(page)).setFiles(file);
          await expectUploadRefused(page, name, {
            path: "/uploads",
            status: 413,
            error: "file_upload_too_large",
          });
        }
        expect(Object.keys(await readFiles(projectId))).toEqual(["large.json"]);
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.choose
  it(
    "does not upload a file removed from the list",
    async () => {
      const page = getE2ePage();
      await gotoFilesPage(page, project);
      await pickUploadFiles(page, [CART, DIGEST, ALERTS]);
      await expectPickedFiles(page, [CART.name, DIGEST.name, ALERTS.name]);
      await pickedFiles(page)
        .filter({ has: page.getByText(DIGEST.name, { exact: true }) })
        .getByRole("button", { name: uiPattern(fileDropAreaMessages.removeFile) })
        .click();
      await expectPickedFiles(page, [CART.name, ALERTS.name]);
      await uploadPickedFiles(page, [CART.name, ALERTS.name]);
      expect(await fileRow(page, DIGEST.name).count()).toBe(0);
      await expectFiles(project.projectId, {
        [CART.name]: imported(CART_STRINGS),
        [ALERTS.name]: imported(ALERT_STRINGS),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.version
  it(
    "adds a version to a file the project has, and creates the new one next to it",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      await uploadFileInBrowser(page, project, CART);
      await expectFiles(projectId, { [CART.name]: imported(CART_STRINGS) });

      const changed = { ...CART_STRINGS, pay: "Pay for the order" };
      // Opened again, so the message of the first upload is gone.
      await openFilesPage(page, project, CART.name);
      await pickUploadFiles(page, [jsonFile(CART.name, changed), DIGEST]);
      await uploadPickedFiles(page, [CART.name, DIGEST.name]);
      await expectFiles(projectId, {
        [CART.name]: imported(changed, ["ingested", "ingested"]),
        [DIGEST.name]: imported(DIGEST_STRINGS),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.choose
  it(
    "keeps the first 10 of 12 files",
    async () => {
      const page = getE2ePage();
      const files = Array.from({ length: MAX_PICKED_FILES + 2 }, (_, index) => {
        const number = String(index + 1).padStart(2, "0");
        return { name: `part-${number}.json`, strings: { title: `Part ${number}` } };
      });
      const kept = files.slice(0, MAX_PICKED_FILES);
      expect(kept).toHaveLength(10);

      await gotoFilesPage(page, project);
      await pickUploadFiles(
        page,
        files.map(({ name, strings }) => jsonFile(name, strings)),
      );
      await expectPickedFiles(
        page,
        kept.map(({ name }) => name),
      );
      await uploadPickedFiles(
        page,
        kept.map(({ name }) => name),
      );
      await expectFiles(
        project.projectId,
        Object.fromEntries(kept.map(({ name, strings }) => [name, imported(strings)])),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.choose
  it(
    "lists a file chosen twice once",
    async () => {
      const page = getE2ePage();
      const folder = await mkdtemp(path.join(tmpdir(), "e2e-upload-"));
      try {
        // A file on disk keeps its modified time, which the page compares. One made in the test
        // would get a new time with each choice.
        const file = path.join(folder, CART.name);
        await writeFile(file, CART.content);
        await gotoFilesPage(page, project);
        await (await openUploadPicker(page)).setFiles(file);
        await expectPickedFiles(page, [CART.name]);
        await (await openUploadPicker(page)).setFiles(file);
        // Picked after it, so the second choice of the first file is done when this one shows.
        await pickUploadFile(page, DIGEST);
        await expectPickedFiles(page, [CART.name, DIGEST.name]);
        await uploadPickedFiles(page, [CART.name, DIGEST.name]);
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
      await expectFiles(project.projectId, {
        [CART.name]: imported(CART_STRINGS),
        [DIGEST.name]: imported(DIGEST_STRINGS),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.refused
  it(
    "refuses an unsupported format and an empty file, and says which file and why",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const empty: UploadFile = { name: "empty.json", mimeType: "application/json", content: "" };

      await gotoFilesPage(page, project);
      await pickUploadFile(page, UNSUPPORTED);
      await expectUploadRefused(page, UNSUPPORTED.name, {
        path: `/projects/${projectId}/files`,
        status: 400,
        error: "unsupported_translation_source_file",
      });

      await gotoFilesPage(page, project);
      await pickUploadFile(page, empty);
      // Refused before it is sent to storage, so there is no version to wait for.
      await expectUploadRefused(page, empty.name, {
        path: "/uploads",
        status: 400,
        error: "invalid_upload_payload",
      });

      expect(await readFiles(projectId)).toEqual({});
      expect(await db.$count(schema.storedFiles, eq(schema.storedFiles.projectId, projectId))).toBe(
        0,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.empty
  it(
    "finishes reading a file that has no strings",
    async () => {
      const page = getE2ePage();
      const none = jsonFile("none.json", {});
      await uploadFileInBrowser(page, project, none);
      await expectFiles(project.projectId, { [none.name]: imported({}) });
      expect(await failedBadge(page, none.name).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.refused
  it(
    "marks a broken file with the reason, until a corrected version is uploaded",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      await uploadFileInBrowser(page, project, {
        ...CART,
        content: '{\n  "title": "Your cart",\n',
      });

      await failedBadge(page, CART.name).waitFor({
        state: "visible",
        timeout: BACKGROUND_WORK.timeout,
      });
      expect(await readFiles(projectId)).toEqual({ [CART.name]: imported({}, ["failed"]) });
      const [version] = await db
        .select({ error: schema.repositorySourceFileVersions.ingestError })
        .from(schema.repositorySourceFileVersions)
        .where(eq(schema.repositorySourceFileVersions.projectId, projectId));
      // The parser's own words, which `hl entries` prints.
      expect(version!.error).toContain("unexpected end of JSON input");
      await fileRow(page, CART.name)
        .getByTitle(
          uiText(projectFilesTreeMessages.extractionFailedTitle, { error: version!.error! }),
        )
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await pickUploadFile(page, CART);
      // Not `uploadPickedFiles`: the last upload's message may still show.
      await uploadButton(page).click();
      await expectFiles(projectId, {
        [CART.name]: imported(CART_STRINGS, ["ingested", "failed"]),
      });
      // The open page follows, without loading it again.
      await failedBadge(page, CART.name).waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.partly
  it(
    "keeps and shows the saved files when one is refused, and leaves only that one to send again",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const started: string[] = [];
      const recordUpload = (request: Request) => {
        if (request.method() === "POST" && new URL(request.url()).pathname.endsWith("/uploads")) {
          started.push((request.postDataJSON() as { filename: string }).filename);
        }
      };

      await gotoFilesPage(page, project);
      await pickUploadFiles(page, [CART, UNSUPPORTED, DIGEST]);
      await expectPickedFiles(page, [CART.name, UNSUPPORTED.name, DIGEST.name]);
      page.on("request", recordUpload);
      try {
        await expectUploadRefused(page, UNSUPPORTED.name, {
          path: `/projects/${projectId}/files`,
          status: 400,
          error: "unsupported_translation_source_file",
        });
        // The open page lists what was saved, without loading it again.
        for (const { name } of [CART, DIGEST]) {
          await fileRow(page, name).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        }
        await expectPickedFiles(page, [UNSUPPORTED.name]);
        await expectFiles(projectId, {
          [CART.name]: imported(CART_STRINGS),
          [DIGEST.name]: imported(DIGEST_STRINGS),
        });
      } finally {
        page.off("request", recordUpload);
      }
      expect(started).toEqual([CART.name, UNSUPPORTED.name, DIGEST.name]);
      expect(await fileRow(page, UNSUPPORTED.name).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.roles
  it(
    "does not let a translator upload source files or import translations",
    async () => {
      const page = getE2ePage();
      const { projectId, organizationSlug } = project;
      await uploadFileInBrowser(page, project, CART);
      await expectFiles(projectId, { [CART.name]: imported(CART_STRINGS) });

      await signInMember(page, admin, "translator");
      const auth = await captureGoSvcAuth(page, new RegExp(`/projects/${projectId}/files$`), () =>
        openFilesPage(page, project, CART.name),
      );
      // The file's row is on the page by now, so a button the role had would be too.
      expect(await addFilesButton(page).count()).toBe(0);
      expect(
        await page
          .getByRole("button", {
            name: uiText(projectFilesPageContentMessages.importTranslations),
            exact: true,
          })
          .count(),
      ).toBe(0);

      const response = await callGoSvc(
        auth,
        "POST",
        goSvcOrgUrl(auth, organizationSlug, "projects", projectId, "files"),
        {
          sourcePath: DIGEST.name,
          contentBase64: Buffer.from(DIGEST.content).toString("base64"),
        },
      );
      expect(response.status, response.text).toBe(403);
      expect(await readFiles(projectId)).toEqual({ [CART.name]: imported(CART_STRINGS) });
    },
    TEST_TIMEOUT_MS,
  );
});
