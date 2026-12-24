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
 * AI jobs on JSON files, up to the files people get back. Only the text may change: notes, limits,
 * nesting, key order and the way numbers are written stay as in the source, so these tests compare
 * the files as text and not as parsed objects.
 *
 * A job runs on the queued pipeline in a workspace with the rollout flag and in the sandbox in any
 * other. Each writes the file with its own code, so every test runs on both.
 */
import type { Page } from "playwright";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { projectFileImportSettingsDialogMessages as importMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-import-settings-dialog.messages";
import { WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG } from "@/lib/flags/workos-flag-entities";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { editorRow, openContentEditor } from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  addProjectMemory,
  downloadJobOutput,
  type JobSourceFile,
  PIPELINE_RUN,
  startFileJob,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import {
  openFileSetting,
  readFileStrings,
  readVisibleSourceTexts,
  saveFileSetting,
} from "../helpers/file-settings";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { downloadTranslations, openFilesPage } from "../helpers/project-files";
import { BACKGROUND_WORK, createApiKey, uploadSourceFile } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";

/** `content` is the text, `context` a note and `char_limit` a limit. One record is named `content`. */
const RECORDS = `{
  "title": {
    "content": "Plan your garden",
    "context": "Heading on the start page",
    "char_limit": 40
  },
  "content": {
    "context": "Text under the heading",
    "content": "Choose what to grow first",
    "char_limit": 60
  },
  "actions": {
    "water": {
      "id": "action-water",
      "content": "Water the beds",
      "context": "Button on a dry day",
      "char_limit": 30,
      "weight": 1.50,
      "enabled": true,
      "icon": null
    },
    "harvest": {
      "id": "action-harvest",
      "char_limit": 30,
      "content": "Pick the beans",
      "context": "Button in late summer"
    }
  }
}
`;

/** Not in alphabetical order. No key is a plural form, whatever its name. */
const NESTED = `{
  "shed": {
    "title": "Tool shed",
    "actions": {
      "open": "Open the shed",
      "close": "Close the shed"
    }
  },
  "bed": {
    "other": "Other beds",
    "count": 3,
    "plural": {
      "other": "Every other bed",
      "label": "More than one bed"
    }
  },
  "app": "Garden planner"
}
`;

const FLAT = `{
  "shed.title": "Tool shed",
  "shed.actions.open": "Open the shed",
  "bed.other": "Other beds",
  "bed.title": "Flower bed",
  "bed.plural.label": "More than one bed",
  "app": "Garden planner"
}
`;

type Workspace = { page: Page; identity: EmulatorIdentity; secret: string };
type JsonFile = JobSourceFile & { project: NativeProjectFixture; path: string; content: string };

async function signInToNewWorkspace(): Promise<Workspace> {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { secret } = await createApiKey(page, identity);
  return { page, identity, secret };
}

/** Adds a project that holds one JSON file, once its import has left exactly these texts. */
async function addJsonFile(
  workspace: Workspace,
  input: {
    path: string;
    content: string;
    /** The strings of the file, in file order. */
    texts: string[];
    sourceLocale?: string;
    targetLocale?: string;
  },
): Promise<JsonFile> {
  const { path, content, texts, sourceLocale = "en-US", targetLocale = FRENCH } = input;
  const targetLocales = [targetLocale];
  const project = await provisionNativeProjectFixture(workspace.identity, "JSON job E2E", {
    sourceLocale,
    targetLocales,
  });
  const { organizationId, projectId } = project;
  const { id: fileId } = await uploadSourceFile(workspace.secret, projectId, path, content, path);
  await waitForSourceTexts(projectId, path, texts);
  return {
    secret: workspace.secret,
    organizationId,
    projectId,
    fileId,
    fileFormat: "json",
    sourceLocale,
    targetLocales,
    project,
    path,
    content,
  };
}

/** Waits until the import has left exactly these source texts, in file order. */
async function waitForSourceTexts(projectId: string, path: string, texts: string[]) {
  await vi.waitFor(async () => {
    expect(await readVisibleSourceTexts(projectId, path)).toEqual(texts);
  }, BACKGROUND_WORK);
}

/** What the AI mock answers for each of these texts. */
function mockTranslations(texts: string[], locale = FRENCH) {
  return Object.fromEntries(texts.map((text) => [text, `[${locale}] ${text}`]));
}

/** The file with only these texts replaced. Each is in the file once. */
function withTranslations(content: string, translations: Record<string, string>) {
  return Object.entries(translations).reduce((file, [text, translation]) => {
    const parts = file.split(JSON.stringify(text));
    expect(parts, `"${text}" is in the file once`).toHaveLength(2);
    return parts.join(JSON.stringify(translation));
  }, content);
}

/**
 * Runs a job on the file and checks that these translations, by source text, are all that changed:
 * in the job's own file, in Download translations and in the project's strings.
 */
async function translateAndCheck(
  { page }: Workspace,
  file: JsonFile,
  onPipeline: boolean,
  translations: Record<string, string>,
) {
  const targetLocale = file.targetLocales[0]!;
  const job = await waitForFileJob(await startFileJob(file));
  expect(job).toMatchObject({ status: "succeeded", lastError: null });
  expect(PIPELINE_RUN.test(job.runId ?? ""), `run ${job.runId}`).toBe(onPipeline);

  const expected = withTranslations(file.content, translations);
  const output = await downloadJobOutput(file.secret, job.outcome, targetLocale);
  expect(output.text).toBe(expected);

  await openFilesPage(page, file.project, file.path);
  const download = await downloadTranslations(page, file.path, targetLocale);
  expect(download.content.toString("utf8")).toBe(expected);

  const strings = Object.values(await readFileStrings(file.projectId, file.path, targetLocale));
  const visible = strings.filter((string) => !string.isHidden);
  expect(Object.fromEntries(visible.map(({ sourceText, text }) => [sourceText, text]))).toEqual(
    translations,
  );
}

describe.each([
  { engine: "on the pipeline", onPipeline: true },
  { engine: "in the sandbox", onPipeline: false },
])("JSON jobs $engine", ({ onPipeline }) => {
  useE2eBrowser();

  let workspace: Workspace;

  beforeAll(async () => {
    workspace = await signInToNewWorkspace();
    if (onPipeline) {
      await enableWorkspaceFlag(workspace.identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
    }
  }, 180_000);

  // @journey files.filters.json
  it(
    "translates only the text of records, once Import filters name their notes and limits",
    async () => {
      const { page } = workspace;
      const texts = [
        "Plan your garden",
        "Choose what to grow first",
        "Water the beds",
        "Pick the beans",
      ];
      const file = await addJsonFile(workspace, {
        path: "records.json",
        content: RECORDS,
        // Without filters, the notes and ids are strings too.
        texts: [
          "Plan your garden",
          "Heading on the start page",
          "Text under the heading",
          "Choose what to grow first",
          "action-water",
          "Water the beds",
          "Button on a dry day",
          "action-harvest",
          "Pick the beans",
          "Button in late summer",
        ],
      });

      const dialog = await openFileSetting(page, file.project, file.path, "importFilters");
      for (const [label, value] of [
        [importMessages.keyPathsLabel, "**.content"],
        [importMessages.contextFieldsLabel, "context"],
        [importMessages.limitFieldsLabel, "char_limit"],
      ] as const) {
        await dialog.getByRole("textbox", { name: uiText(label), exact: true }).fill(value);
      }
      await saveFileSetting(dialog, "importFilters");
      await waitForSourceTexts(file.projectId, file.path, texts);

      await translateAndCheck(workspace, file, onPipeline, mockTranslations(texts));

      const strings = await readFileStrings(file.projectId, file.path);
      expect(strings["title.content"]).toMatchObject({
        context: expect.stringContaining("Heading on the start page"),
        maxLength: 40,
      });
      expect(strings["content.content"]).toMatchObject({
        sourceText: "Choose what to grow first",
        context: expect.stringContaining("Text under the heading"),
        maxLength: 60,
      });
      // The strings the filters dropped are still stored, but nothing translated them.
      const dropped = Object.entries(strings).filter(([, string]) => string.isHidden);
      expect(dropped.map(([key]) => key).sort()).toEqual([
        "actions.harvest.context",
        "actions.harvest.id",
        "actions.water.context",
        "actions.water.id",
        "content.context",
        "title.context",
      ]);
      for (const [key, string] of dropped) {
        expect(string.text, key).toBeNull();
      }

      await openContentEditor(page, file.project, file.path);
      for (const text of texts) {
        await editorRow(page, text).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      expect(await page.locator("[data-segment-row]").count()).toBe(texts.length);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.format.json
  it.each([
    {
      shape: "nested",
      content: NESTED,
      strings: {
        "shed.title": "Tool shed",
        "shed.actions.open": "Open the shed",
        "shed.actions.close": "Close the shed",
        "bed.other": "Other beds",
        "bed.plural.other": "Every other bed",
        "bed.plural.label": "More than one bed",
        app: "Garden planner",
      },
    },
    {
      shape: "flat, with dots in its keys",
      content: FLAT,
      strings: {
        "shed.title": "Tool shed",
        "shed.actions.open": "Open the shed",
        "bed.other": "Other beds",
        "bed.title": "Flower bed",
        "bed.plural.label": "More than one bed",
        app: "Garden planner",
      },
    },
  ])(
    "keeps the nesting and key order of a file that is $shape, and adds no plural forms",
    async ({ content, strings }) => {
      const texts = Object.values(strings);
      const file = await addJsonFile(workspace, { path: "garden.json", content, texts });
      await translateAndCheck(workspace, file, onPipeline, mockTranslations(texts));

      // French has a plural form that English lacks, which would be a key of its own here.
      const stored = await readFileStrings(file.projectId, file.path);
      expect(
        Object.fromEntries(
          Object.entries(stored).map(([key, { sourceText }]) => [key, sourceText]),
        ),
      ).toEqual(strings);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.format.json
  it(
    "keeps tags, inline styles and placeholders, also when a translation moves them",
    async () => {
      const styled =
        '<p style="color: #2f6f4f; margin: 0 4px">Hello <strong class="name">{name}</strong>, your beans are ready.</p>';
      const link =
        'Read <a href="https://example.com/guide?bed=1&row=2" target="_blank">the guide</a> first';
      const badge = "New <span></span>seeds for {0} beds";
      const summary = "Row {0} of {1}, planted by {gardener}";
      const strings = { styled, link, badge, summary };
      const texts = Object.values(strings);
      const file = await addJsonFile(workspace, {
        path: "messages.json",
        content: `${JSON.stringify(strings, null, 2)}\n`,
        texts,
      });
      // The AI mock never moves anything, so the reordered translations come from the memory.
      const reordered = {
        [badge]: "Pour {0} parterres : <span></span>nouvelles graines",
        [summary]: "Plantée par {gardener} : rang {1}, {0}",
      };
      await addProjectMemory(file, reordered);
      await translateAndCheck(workspace, file, onPipeline, {
        ...mockTranslations([styled, link]),
        ...reordered,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.format.json
  it(
    "translates a Chinese file with full-width punctuation next to its placeholders",
    async () => {
      const strings = {
        greeting: "欢迎回来，{name}！",
        progress: "第{0}行，共{1}行（由{gardener}种植）。",
        tip: "请先阅读“{guide}”：每天浇水{0}次。",
      };
      const texts = Object.values(strings);
      const file = await addJsonFile(workspace, {
        path: "messages.json",
        content: `${JSON.stringify(strings, null, 2)}\n`,
        texts,
        sourceLocale: "zh-CN",
        targetLocale: "en-US",
      });
      await translateAndCheck(workspace, file, onPipeline, mockTranslations(texts, "en-US"));
    },
    TEST_TIMEOUT_MS,
  );
});
