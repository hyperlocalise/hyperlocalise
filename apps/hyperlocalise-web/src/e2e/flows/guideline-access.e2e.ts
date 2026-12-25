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
/**
 * Only admins and localization managers open and change guidelines, in the app and through go-svc.
 * Everyone else meets them through the guideline check.
 */
import { randomUUID } from "node:crypto";

import { asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { guidelineDocumentAssignmentsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-document-assignments.messages";
import { guidelineDocumentDetailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-document-detail-content.messages";
import { guidelineDocumentsSectionMessages as listMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-documents-section.messages";
import { guidelineTextDocumentDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-text-document-dialog.messages";
import { guidelineUploadMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/upload/_components/guideline-upload.messages";
import { contentEditorGuidelineCheckMessages } from "@/components/content-editor/project-file/content-editor-guideline-checks.messages";
import { contentEditorViewTitleMessages } from "@/components/content-editor/workspace/views/content-editor-view-registry.messages";
import { featureTeaserMessages } from "@/components/feature-teaser/feature-teaser-registry";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import { e2eUrl, organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { setWorkspacePlan } from "../helpers/billing";
import {
  editorRow,
  openContentEditor,
  provisionFileTranslator,
  seedSourceFile,
  signInMember,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { captureGoSvcAuth, goSvcOrgUrl, type GoSvcAuth } from "../helpers/glossary-access-fixture";
import {
  assignedProjectIds,
  guidelineRow,
  INDEXED,
  openKnowledge,
  provisionGuidelineWorld,
  seedAssignment,
  seedGuideline,
  waitUntilIndexed,
  type GuidelineWorld,
} from "../helpers/guideline-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { readPlaywrightDownload } from "../helpers/project-files";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_WAIT = { timeout: 30_000 };
const VISIBLE = { state: "visible", ...UI_WAIT } as const;
const ROLES_WITHOUT_GUIDELINES = ["developer", "reviewer", "translator", "member"] as const;

type StoredWorld = GuidelineWorld & { documentId: string };

/** A workspace whose guideline is indexed and assigned to project A only. */
async function provisionStoredGuideline(page: Page): Promise<StoredWorld> {
  const world = await provisionGuidelineWorld(page);
  const auth = await openKnowledge(page, world);
  const documentId = await seedGuideline(auth, world);
  await seedAssignment(auth, world, documentId, world.projectA);
  return { ...world, documentId };
}

/** The workspace's guidelines and their projects, without what the worker changes by itself. */
async function readStoredGuidelines(organizationId: string) {
  const documents = schema.guidelineDocuments;
  const assignments = schema.guidelineDocumentProjects;
  return {
    documents: await db
      .select({
        id: documents.id,
        title: documents.title,
        filename: documents.filename,
        content: documents.content,
        storageKey: documents.storageKey,
        revisionId: documents.revisionId,
        version: documents.version,
        locales: documents.locales,
        isGlobal: documents.isGlobal,
        mandatory: documents.mandatory,
      })
      .from(documents)
      .where(eq(documents.organizationId, organizationId))
      .orderBy(asc(documents.id)),
    assignments: await db
      .select({ documentId: assignments.documentId, projectId: assignments.projectId })
      .from(assignments)
      .where(eq(assignments.organizationId, organizationId))
      .orderBy(asc(assignments.documentId), asc(assignments.projectId)),
  };
}

type GuidelineRequest = { method: string; path: string[]; body?: () => unknown };

/** A new file for a guideline, as the app's upload form sends it. */
function guidelineForm() {
  const form = new FormData();
  form.set("title", "Changed by someone else");
  form.set("file", new Blob(["Changed text."], { type: "text/plain" }), "changed.txt");
  return form;
}

/** The requests that read one guideline: its text, its file and its projects. */
function documentReads(documentId: string): GuidelineRequest[] {
  const document = ["guidelines", "documents", documentId];
  return [
    { method: "GET", path: document },
    { method: "GET", path: [...document, "download"] },
    { method: "GET", path: [...document, "projects"] },
  ];
}

/** The requests that change one guideline, or assign it to a project and take it off another. */
function documentWrites(
  documentId: string,
  projects: { assign: string; unassign: string },
): GuidelineRequest[] {
  const document = ["guidelines", "documents", documentId];
  return [
    { method: "PUT", path: document, body: () => ({ title: "Changed", isGlobal: true }) },
    { method: "PUT", path: document, body: guidelineForm },
    {
      method: "POST",
      path: [...document, "projects"],
      body: () => ({ projectId: projects.assign }),
    },
    { method: "DELETE", path: [...document, "projects", projects.unassign] },
    { method: "DELETE", path: document },
  ];
}

const UPLOAD: GuidelineRequest = {
  method: "POST",
  path: ["guidelines", "documents"],
  body: guidelineForm,
};

/** Sends a request to go-svc as the person, and returns the status and the raw body. */
async function send(auth: GoSvcAuth, slug: string, { method, path, body }: GuidelineRequest) {
  const content = body?.();
  const isForm = content instanceof FormData;
  const response = await fetch(goSvcOrgUrl(auth, slug, ...path), {
    method,
    headers: {
      ...auth.headers,
      // fetch names the boundary of a form by itself.
      ...(content === undefined || isForm ? {} : { "content-type": "application/json" }),
    },
    body: isForm ? content : content === undefined ? undefined : JSON.stringify(content),
  });
  return { status: response.status, text: await response.text() };
}

/**
 * Sends each request, and fails unless go-svc refuses it with this status and code, shows nothing
 * of the guideline and changes nothing in its workspace.
 */
async function expectRefused(
  auth: GoSvcAuth,
  slug: string,
  world: StoredWorld,
  requests: GuidelineRequest[],
  refusal: { status: number; error: string },
) {
  const before = await readStoredGuidelines(world.organizationId);
  expect(before.documents).toHaveLength(1);
  expect(before.assignments).toEqual([
    { documentId: world.documentId, projectId: world.projectA.projectId },
  ]);
  for (const request of requests) {
    const label = `${request.method} ${request.path.join("/")}`;
    const { status, text } = await send(auth, slug, request);
    expect(status, `${label}: ${text}`).toBe(refusal.status);
    expect(JSON.parse(text), label).toMatchObject({ error: refusal.error });
    expect(text, label).not.toContain(world.title);
    expect(text, label).not.toContain(world.content);
    expect(await readStoredGuidelines(world.organizationId), label).toEqual(before);
  }
}

/** Every Guideline page of the workspace and of project A. */
function guidelinePagePaths(world: StoredWorld) {
  const project = `/projects/${world.projectA.projectId}`;
  return [
    "/knowledge",
    "/knowledge/upload",
    `/knowledge/${world.documentId}`,
    `${project}/knowledge`,
    `${project}/knowledge/upload`,
    `${project}/knowledge/${world.documentId}`,
  ].map((path) => organizationPath(world.slug, path));
}

/** The sidebar's link to the workspace's Guideline page. */
function guidelineLink(page: Page, slug: string) {
  return page.locator(`a[href$="${organizationPath(slug, "/knowledge")}"]`);
}

describe("Guideline access", () => {
  useE2eBrowser();

  // @journey guide.access
  it(
    "lets a localization manager upload, read, download, edit, assign and delete a guideline",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      await signInMember(page, world.identity, "localization_manager");
      await guidelineLink(page, world.slug).first().waitFor(VISIBLE);

      await openPage(
        page,
        organizationPath(world.slug, "/knowledge/upload"),
        "page-guideline-upload",
      );
      await dismissUpdateAnnouncer(page, 1_000);
      const upload = page.getByTestId("page-guideline-upload");
      const submit = upload.getByRole("button", {
        name: uiText(guidelineUploadMessages.uploadFile),
      });
      // The page renders before it hydrates, and a file chosen before that is ignored.
      await vi.waitFor(
        async () => {
          if (!(await submit.isEnabled())) {
            await upload.locator('input[type="file"]').setInputFiles({
              name: world.title,
              mimeType: "text/plain",
              buffer: Buffer.from(world.content),
            });
          }
          expect(await submit.isEnabled()).toBe(true);
        },
        { timeout: 30_000, interval: 500 },
      );
      await submit.click();
      await page.getByTestId("page-guidelines").waitFor(VISIBLE);
      await guidelineRow(page, world.title)
        .getByText(uiText(listMessages.ready), { exact: true })
        .waitFor({ state: "visible", timeout: INDEXED.timeout });
      const uploaded = await vi.waitFor(async () => {
        const [document] = (await readStoredGuidelines(world.organizationId)).documents;
        expect(document).toMatchObject({ filename: world.title, content: world.content });
        return document!;
      }, UI_WAIT);
      await waitUntilIndexed(uploaded.id, world.content);

      // The project's own Guideline page is open to them too.
      await openPage(
        page,
        organizationPath(world.slug, `/projects/${world.projectA.projectId}/knowledge`),
        "page-guidelines",
      );

      await openPage(
        page,
        organizationPath(world.slug, `/knowledge/${uploaded.id}`),
        "page-guideline-document",
      );
      const documentPage = page.getByTestId("page-guideline-document");
      await documentPage.getByText(world.content).first().waitFor(VISIBLE);
      const [download] = await Promise.all([
        page.waitForEvent("download", UI_WAIT),
        documentPage
          .getByRole("button", {
            name: uiText(guidelineDocumentDetailMessages.download),
            exact: true,
          })
          .click(),
      ]);
      expect(download.suggestedFilename()).toBe(world.title);
      expect((await readPlaywrightDownload(download)).toString("utf8")).toBe(world.content);

      await documentPage
        .getByRole("button", { name: uiText(guidelineDocumentDetailMessages.edit), exact: true })
        .click();
      const editor = page.getByRole("dialog", {
        name: uiText(guidelineTextDocumentDialogMessages.editTitle),
      });
      await editor.waitFor(VISIBLE);
      const renamed = `Renamed ${world.title}`;
      await editor
        .getByRole("textbox", {
          name: uiText(guidelineTextDocumentDialogMessages.titleLabel),
          exact: true,
        })
        .fill(renamed, UI_WAIT);
      await editor
        .getByRole("button", { name: uiText(guidelineTextDocumentDialogMessages.save) })
        .click();
      await editor.waitFor({ state: "detached", ...UI_WAIT });
      await documentPage.getByRole("heading", { name: renamed, exact: true }).waitFor(VISIBLE);
      expect((await readStoredGuidelines(world.organizationId)).documents).toMatchObject([
        { id: uploaded.id, title: renamed },
      ]);

      const assignments = page.getByTestId("guideline-document-assignments");
      const projectLink = assignments.getByRole("link", {
        name: world.projectA.projectName,
        exact: true,
      });
      await assignments.getByRole("combobox").click();
      await page.getByRole("option", { name: world.projectA.projectName, exact: true }).click();
      await assignments
        .getByRole("button", {
          name: uiText(guidelineDocumentAssignmentsMessages.assign),
          exact: true,
        })
        .click();
      await projectLink.waitFor(VISIBLE);
      expect(await assignedProjectIds(uploaded.id)).toEqual([world.projectA.projectId]);
      await assignments
        .getByRole("button", {
          name: uiText(guidelineDocumentAssignmentsMessages.remove),
          exact: true,
        })
        .click();
      await waitForDone(page, doneMarkMessages.removed);
      expect(await assignedProjectIds(uploaded.id)).toEqual([]);

      await openPage(page, organizationPath(world.slug, "/knowledge"), "page-guidelines");
      await guidelineRow(page, renamed)
        .getByRole("button", { name: uiText(listMessages.delete) })
        .click();
      const confirm = page.getByRole("alertdialog", { name: uiPattern(listMessages.deleteTitle) });
      await confirm.waitFor(VISIBLE);
      await confirm.getByRole("button", { name: uiText(listMessages.deleteConfirm) }).click();
      await vi.waitFor(
        async () =>
          expect((await readStoredGuidelines(world.organizationId)).documents).toEqual([]),
        { timeout: 30_000, interval: 250 },
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.check
  it(
    "still checks a translator's text in the editor against the guideline",
    async () => {
      const page = getE2ePage();
      const provisioned = await provisionGuidelineWorld(page);
      const word = `Vexqil${randomUUID().slice(0, 8)}`;
      const project = provisioned.projectA;
      // The AI mock says that a text with this word breaks the guideline.
      const world = { ...provisioned, content: `Never use the old name. MOCK_AI_FORBID_${word}` };
      const auth = await openKnowledge(page, world);
      await seedAssignment(auth, world, await seedGuideline(auth, world), project);
      await db
        .update(schema.projects)
        .set({
          qaCheckPolicy: {
            ...DEFAULT_QA_POLICY,
            guideline: { enabled: true, severity: "warning" },
          },
        })
        .where(eq(schema.projects.id, project.projectId));
      const sourceText = "Continue shopping";
      const file = await seedSourceFile(project, "locales/guideline-access.json", [
        { key: "checkout.continue", sourceText, text: "Continuer les achats" },
      ]);
      const translator = await provisionFileTranslator(world.identity, project, file);
      await page.context().clearCookies();
      await loginAsIdentity(page, translator.identity);

      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, sourceText);
      await row.click(UI_WAIT);
      await page.getByRole("tab", { name: uiPattern(contentEditorViewTitleMessages.qa) }).click();
      await typeTranslation(page, row, `Continuer avec ${word}`);
      const checks = page.locator("[data-qa-details]").getByTestId("editor-format-checks");
      await checks
        .getByRole("button", {
          name: uiText(contentEditorGuidelineCheckMessages.explain),
          exact: true,
        })
        .click(UI_WAIT);
      await checks.getByText(`The guideline forbids "${word}".`, { exact: true }).waitFor(VISIBLE);
    },
    TEST_TIMEOUT_MS,
  );

  describe("for everyone who does not manage guidelines", () => {
    let world: StoredWorld;

    beforeAll(async () => {
      world = await provisionStoredGuideline(getE2ePage());
    }, TEST_TIMEOUT_MS);

    // @journey guide.access
    it.each(ROLES_WITHOUT_GUIDELINES)(
      "closes the pages and the API to a %s, and changes nothing",
      async (role) => {
        const page = getE2ePage();
        // In the team that holds the projects, so a refusal is the role's doing alone.
        await signInMember(page, world.identity, role);
        await waitForSettledPage(page);
        expect(await guidelineLink(page, world.slug).count()).toBe(0);

        for (const path of guidelinePagePaths(world)) {
          await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
          await page.waitForURL(
            (url) =>
              url.pathname === "/auth/access-denied" &&
              url.searchParams.get("reason") === "insufficient-permissions",
            UI_WAIT,
          );
          await page.getByTestId("page-access-denied").waitFor(VISIBLE);
        }

        // They have no Guideline page to take a token from, and everyone may open Members.
        const auth = await captureGoSvcAuth(page, /\/members$/, () =>
          openPage(page, organizationPath(world.slug, "/settings/members"), "page-members"),
        );
        const projectDocuments = ["projects", world.projectA.projectId, "guidelines", "documents"];
        await expectRefused(
          auth,
          world.slug,
          world,
          [
            { method: "GET", path: ["guidelines", "documents"] },
            { method: "GET", path: ["guidelines", "documents", "assignments"] },
            ...documentReads(world.documentId),
            // Older clients still read through the project.
            { method: "GET", path: projectDocuments },
            { method: "GET", path: [...projectDocuments, world.documentId] },
            { method: "GET", path: [...projectDocuments, world.documentId, "download"] },
            UPLOAD,
            ...documentWrites(world.documentId, {
              assign: world.projectB.projectId,
              unassign: world.projectA.projectId,
            }),
          ],
          { status: 403, error: "forbidden" },
        );
      },
      TEST_TIMEOUT_MS,
    );

    // @journey guide.access
    it(
      "hides the guideline from an admin of another workspace",
      async () => {
        const page = getE2ePage();
        await page.context().clearCookies();
        const outsider = await loginAsAdmin(page);
        const ownSlug = outsider.organizationSlug;
        const ownProject = await provisionNativeProjectFixture(outsider, "Outsider project");
        const auth = await captureGoSvcAuth(page, /\/guidelines\/documents$/, () =>
          openPage(page, organizationPath(ownSlug, "/knowledge"), "page-guidelines"),
        );

        const list = await send(auth, ownSlug, {
          method: "GET",
          path: ["guidelines", "documents"],
        });
        expect(list.status, list.text).toBe(200);
        expect(JSON.parse(list.text)).toMatchObject({ guidelineDocuments: [] });

        const requests = [
          ...documentReads(world.documentId),
          ...documentWrites(world.documentId, {
            assign: ownProject.projectId,
            unassign: world.projectA.projectId,
          }),
        ];
        // In their own workspace the guideline does not exist, and they cannot enter the other.
        await expectRefused(auth, ownSlug, world, requests, {
          status: 404,
          error: "guideline_document_not_found",
        });
        await expectRefused(auth, world.slug, world, [...requests, UPLOAD], {
          status: 403,
          error: "organization_access_denied",
        });

        await page.goto(e2eUrl(organizationPath(ownSlug, `/knowledge/${world.documentId}`)), {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        // The page retries a failed request a few times before it gives up.
        await page
          .getByText(uiText(guidelineDocumentDetailMessages.loadFailed), { exact: true })
          .waitFor({ state: "visible", timeout: 60_000 });
        expect(await page.getByText(world.title).count()).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );
  });

  // @journey guide.access
  it(
    "shows the feature teaser and refuses the API on a plan without guidelines",
    async () => {
      const page = getE2ePage();
      const world = await provisionStoredGuideline(page);
      const auth = await openKnowledge(page, world);
      await setWorkspacePlan(world.organizationId, "free");

      for (const path of guidelinePagePaths(world)) {
        await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
        await page
          .getByText(uiText(featureTeaserMessages.guidelineEarlyAccessTitle), { exact: true })
          .first()
          .waitFor(VISIBLE);
        expect(await page.getByText(world.title).count()).toBe(0);
      }

      await expectRefused(
        auth,
        world.slug,
        world,
        [
          { method: "GET", path: ["guidelines", "documents"] },
          ...documentReads(world.documentId),
          UPLOAD,
          ...documentWrites(world.documentId, {
            assign: world.projectB.projectId,
            unassign: world.projectA.projectId,
          }),
        ],
        { status: 403, error: "feature_unavailable" },
      );
    },
    TEST_TIMEOUT_MS,
  );
});
