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
// @vitest-environment happy-dom
import { cleanup, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { useSegmentActivityOpener } from "@/packages/content-editor/viewing-activity/activity-opener";
import {
  useContentEditorStringQuestions,
  type ContentEditorStringQuestions,
} from "@/components/content-editor/intelligence/content-editor-string-questions-context";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { ContentEditorWorkspaceProvider } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

import { createContentEditorLoadingWorkspaceState } from "./project-file-content-editor-mapper";
import { ProjectFileContentEditorWorkspace } from "./project-file-content-editor-workspace";

/*
 * Someone here through a task (a vendor, or a member given a task outside their teams) may use
 * only the editor routes the service opens to them. The service stand-in below answers those
 * and records every other request, so a save that still asks for something closed fails here.
 */

const { calls, closedCalls, goSvcClient, container, queueExtras, referenceFiles, validated } =
  vi.hoisted(() => {
    const calls: string[] = [];
    const closedCalls: string[] = [];
    const container: {
      props: Record<string, never> | null;
      hasHistory: boolean;
      questions: ContentEditorStringQuestions | null;
    } = {
      props: null,
      hasHistory: false,
      questions: null,
    };
    const queueExtras: { value: Record<string, unknown> } = { value: {} };
    const referenceFiles: { value: { id: string }[] } = { value: [] };
    const validated: { modes: string[] | null; maxLength?: number } = { modes: null };
    type Query = { sourcePath: string; targetLocale: string; limit: number };
    const open: Record<string, (...args: never[]) => Promise<unknown>> = {
      "cat.queue": async (_organizationSlug: string, _projectId: string, query: Query) => ({
        contentEditorQueue: {
          sourcePath: query.sourcePath,
          filename: query.sourcePath,
          provider: null,
          targetLocale: query.targetLocale,
          canEditTranslations: true,
          truncated: false,
          segments: [
            {
              externalStringId: "a-1",
              key: "key.a-1",
              sourceText: "Source a-1",
              context: null,
              type: "text",
              sourcePath: query.sourcePath,
            },
          ],
          pagination: {
            offset: 0,
            limit: query.limit,
            returnedCount: 1,
            totalCount: 1,
            hasMore: false,
          },
          ...queueExtras.value,
        },
      }),
      "cat.targets": async () => ({ targets: [] }),
      "cat.segmentQuestions": async () => ({ questions: [], canAsk: true }),
      "cat.askQuestion": async (
        _org: string,
        _project: string,
        segmentId: string,
        body: never,
      ) => ({
        question: { ...(body as object), id: segmentId },
      }),
      "job.listReferenceFiles": async () => ({ files: referenceFiles.value }),
      "cat.segmentComments": async () => ({ comments: [] }),
      "cat.validateSegment": async (body: { modes: string[]; maxLength?: number }) => {
        validated.modes = body.modes;
        validated.maxLength = body.maxLength;
        return { checks: [] };
      },
      "cat.saveTranslation": async (
        _organizationSlug: string,
        _projectId: string,
        body: never,
      ) => ({
        translation: { ...(body as object), status: "draft" },
      }),
    };
    const fake = (path: string[]): unknown =>
      new Proxy(() => undefined, {
        get: (_target, property) =>
          typeof property === "string" ? fake([...path, property]) : undefined,
        apply: (_target, _self, args) => {
          const name = path.join(".");
          calls.push(name);
          const handler = open[name];
          if (handler) {
            return handler(...(args as never[]));
          }
          closedCalls.push(name);
          return Promise.reject(new Error(`closed to a task owner: ${name}`));
        },
      });
    return {
      calls,
      closedCalls,
      goSvcClient: fake([]),
      container,
      queueExtras,
      referenceFiles,
      validated,
    };
  });

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: goSvcClient, loading: false }),
}));
vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/jobs/job_1/strings",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/api-client-instance", () => {
  const fake = (): unknown =>
    new Proxy(() => undefined, {
      get: (_target, property) => (typeof property === "string" ? fake() : undefined),
      apply: () => Promise.resolve({ status: 403, ok: false, json: async () => ({}) }),
    });
  return { apiClient: fake() };
});
// The editor's own screen is not under test: its handlers are called as the screen would.
vi.mock("@/components/content-editor/workspace/content-editor-workspace-container", () => ({
  ContentEditorWorkspaceContainer: function Container(props: Record<string, never>) {
    container.props = props;
    // What the editor's menus ask to know whether a string's history can be opened.
    container.hasHistory = useSegmentActivityOpener() !== null;
    container.questions = useContentEditorStringQuestions();
    return null;
  },
}));

type SaveTranslation = (
  segment: { id: string; sourceText: string },
  locale: string,
  text: string,
) => Promise<void>;

async function openEditor(
  taskScoped: boolean,
  taskAiSuggestionAllowed = false,
  from: Pick<
    ComponentProps<typeof ProjectFileContentEditorWorkspace>,
    "jobId" | "initialQueueAdvanced"
  > = {},
) {
  renderWithContentEditorProviders(
    <ContentEditorWorkspaceProvider
      initialState={createContentEditorLoadingWorkspaceState({
        sourcePath: "a.json",
        sourceLocale: "en",
        targetLocale: "de",
      })}
    >
      <ProjectFileContentEditorWorkspace
        organizationSlug="acme"
        projectId="p1"
        projectSource="native"
        sourceLocale="en"
        sourcePath="a.json"
        targetLocale="de"
        layout="fullscreen"
        taskScoped={taskScoped}
        taskAiSuggestionAllowed={taskAiSuggestionAllowed}
        {...from}
      />
    </ContentEditorWorkspaceProvider>,
  );
  await waitFor(() => {
    const multilingual = container.props?.multilingual as { canEdit?: boolean } | undefined;
    expect(multilingual?.canEdit).toBe(true);
  });
  return (container.props!.multilingual as { onSaveTranslation: SaveTranslation })
    .onSaveTranslation;
}

afterEach(() => {
  calls.length = 0;
  closedCalls.length = 0;
  container.props = null;
  container.hasHistory = false;
  container.questions = null;
  queueExtras.value = {};
  referenceFiles.value = [];
  validated.modes = null;
  validated.maxLength = undefined;
});

describe("the editor for someone here through a task", () => {
  it("saves a string asking only for what a task owner may reach", async () => {
    queueExtras.value = { qaChecks: DEFAULT_QA_POLICY };
    const save = await openEditor(true);

    await save({ id: "a-1", sourceText: "Source a-1" }, "de", "Quelle a-1");

    expect(validated.modes?.length).toBeGreaterThan(0);
    expect(calls).toContain("cat.saveTranslation");
    expect(closedCalls).toEqual([]);
  });

  it("offers the AI suggestion when the person's role runs AI actions", async () => {
    const suggestion = () =>
      (container.props?.services as { generateAiRecommendation?: unknown } | undefined)
        ?.generateAiRecommendation;

    await openEditor(true, false);
    expect(suggestion()).toBeUndefined();
    cleanup();

    await openEditor(true, true);
    expect(suggestion()).toBeTypeOf("function");
  });

  it("can open a string's history, which does not depend on the grouped view", async () => {
    await openEditor(true);

    expect(container.hasHistory).toBe(true);
    expect(closedCalls).toEqual([]);
  });

  it("asks about a string of the task's file, in its language", async () => {
    await openEditor(true);

    await expect(container.questions!.ask("a-1", "Which screen?")).resolves.toEqual({
      id: "a-1",
      sourcePath: "a.json",
      targetLocale: "de",
      text: "Which screen?",
    });
    await expect(container.questions!.load("a-1")).resolves.toMatchObject({ canAsk: true });
    expect(closedCalls).toEqual([]);
  });

  it("leaves people on the project's team to ask in Queries", async () => {
    await openEditor(false);

    expect(container.questions).toBeNull();
  });

  it("is checked against the project's rules as sent with the task, not the defaults", async () => {
    queueExtras.value = {
      qaChecks: {
        ...DEFAULT_QA_POLICY,
        ...Object.fromEntries(
          Object.entries(DEFAULT_QA_POLICY).map(([check, setting]) => [
            check,
            { ...setting, enabled: false },
          ]),
        ),
      },
    };
    const save = await openEditor(true);

    await save({ id: "a-1", sourceText: "Source a-1" }, "de", "Quelle a-1");

    // With every check switched off the validator is asked for none.
    expect(validated.modes).toEqual([]);
    expect(calls).toContain("cat.saveTranslation");
    expect(closedCalls).toEqual([]);
  });

  it("checks a merged row's save against the strictest limit of its copies", async () => {
    queueExtras.value = {
      qaChecks: DEFAULT_QA_POLICY,
      segments: [
        {
          externalStringId: "a-1",
          key: "key.a-1",
          sourceText: "Source a-1",
          context: null,
          type: "text",
          sourcePath: "a.json",
          maxLength: 14,
          occurrenceCount: 2,
          otherCopiesMaxLength: 8,
        },
      ],
    };
    await openEditor(true);
    const { onSaveDraft } = container.props!.review as {
      onSaveDraft: (segmentId: string, text: string) => Promise<unknown>;
    };

    await onSaveDraft("a-1", "Quelle");

    expect(validated.maxLength).toBe(8);
    expect(calls).toContain("cat.saveTranslation");
  });

  it("still reads the project's own QA settings for someone on the project's team", async () => {
    const save = await openEditor(false);

    // The settings request is refused in this stand-in, so the save is stopped as it always was.
    await expect(
      save({ id: "a-1", sourceText: "Source a-1" }, "de", "Quelle a-1"),
    ).rejects.toThrow();
    expect(closedCalls).toContain("qaReport.project.list");
    expect(calls).not.toContain("cat.saveTranslation");
  });
});

describe("the reference files of the job the editor was opened from", () => {
  it.each([
    ["a task", true, { jobId: "job_1" }],
    ["a job's page", false, { jobId: "job_1" }],
    ["a job made of strings", false, { initialQueueAdvanced: { jobId: "job_1" } }],
  ])("are there from %s", async (_name, taskScoped, from) => {
    referenceFiles.value = [{ id: "file_1" }, { id: "file_2" }];
    await openEditor(taskScoped, false, from);

    await waitFor(() =>
      expect(container.props).toMatchObject({
        referenceFilesJobId: "job_1",
        referenceFileCount: 2,
      }),
    );
  });

  it("have no panel when the job has none", async () => {
    await openEditor(true, false, { jobId: "job_1" });

    await waitFor(() => expect(calls).toContain("job.listReferenceFiles"));
    expect(container.props).toMatchObject({ referenceFilesJobId: null });
  });

  it("are not asked for when the editor was opened from the project", async () => {
    await openEditor(false);

    expect(container.props).toMatchObject({ referenceFilesJobId: null });
    expect(calls).not.toContain("job.listReferenceFiles");
  });
});
