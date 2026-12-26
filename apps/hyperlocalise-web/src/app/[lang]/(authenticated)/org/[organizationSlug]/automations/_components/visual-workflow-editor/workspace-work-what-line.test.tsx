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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type {
  VisualNodeConfig,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
} from "@/lib/visual-workflows/schema/types";

import {
  TaskClaimAccessNote,
  TaskOpensAfterField,
} from "@/packages/workflows/choosing-work/task-fields";
import { WorkspaceTaskSplitField } from "./workspace-task-split-field";
import { DEFAULT_WORK_SCOPE } from "@/packages/workflows/choosing-work/work-scope";
import { fakeWorkWhatSources, workStepEdge, workStepNode } from "./work-what.fixture";
import { WorkWhatConvertButton } from "@/packages/workflows/choosing-work/work-what-line";
import { WorkspaceWorkWhatLine } from "./workspace-work-what-line";
import type { WorkWhatSources } from "./work-what-sources";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { project: { files: async () => ({ files: [] }) } },
    loading: false,
  }),
}));

const TITLES: Record<string, string> = {
  trigger: "Source upload",
  translate: "AI translate",
  task: "Assign task",
  review: "Assign task",
  qa: "Run QA",
};
const stepTitle = (nodeId: string) => TITLES[nodeId] ?? nodeId;

const TRIGGER = workStepNode("trigger", "trigger.source_upload", { projectId: "project-1" });
const TRANSLATE = workStepNode("translate", "action.machine_translate", {
  projectId: "{{ trigger.projectId }}",
  scope: DEFAULT_WORK_SCOPE,
});

function Harness({
  initial,
  others = [TRIGGER],
  edges = [],
  sources,
  onChange,
  parts = "line",
}: {
  initial: VisualWorkflowRfNode;
  others?: VisualWorkflowRfNode[];
  edges?: VisualWorkflowRfEdge[];
  sources: WorkWhatSources;
  onChange: (config: VisualNodeConfig) => void;
  parts?: "line" | "task";
}) {
  const [node, setNode] = useState(initial);
  const nodes = [...others, node];
  const onChangeConfig = (config: VisualNodeConfig) => {
    setNode({ ...node, data: { ...node.data, config } });
    onChange(config);
  };
  const config = node.data.config;
  return (
    <>
      <WorkspaceWorkWhatLine
        node={node}
        nodes={nodes}
        edges={edges}
        organizationSlug="acme"
        stepTitle={stepTitle}
        sources={sources}
        onChangeConfig={onChangeConfig}
      />
      <WorkWhatConvertButton node={node} edges={edges} onChangeConfig={onChangeConfig} />
      {parts === "task" && config.kind === "action.create_task" ? (
        <>
          <WorkspaceTaskSplitField
            config={config}
            nodes={nodes}
            organizationSlug="acme"
            sources={sources}
            onChangeConfig={onChangeConfig}
          />
          <TaskClaimAccessNote config={config} />
          <TaskOpensAfterField
            node={node}
            config={config}
            nodes={nodes}
            edges={edges}
            stepTitle={stepTitle}
            onChangeConfig={onChangeConfig}
          />
        </>
      ) : null}
    </>
  );
}

function renderLine(
  initial: VisualWorkflowRfNode,
  options: Partial<Parameters<typeof Harness>[0]> = {},
) {
  const onChange = vi.fn();
  const sources = options.sources ?? fakeWorkWhatSources();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <Harness initial={initial} {...options} sources={sources} onChange={onChange} />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return { onChange, sources, user: userEvent.setup() };
}

function lastScope(onChange: ReturnType<typeof vi.fn>) {
  return (onChange.mock.lastCall![0] as { scope: unknown }).scope;
}

describe("WorkspaceWorkWhatLine", () => {
  it("says what the step works on and counts it in the trigger's project", async () => {
    const { sources } = renderLine(TRANSLATE);

    expect(screen.getByTestId("vw-what-sentence").textContent).toBe(
      "Translate the files that started this run into all project languages, all strings",
    );
    expect((await screen.findByTestId("vw-what-count")).textContent).toBe(
      "12 files · 4 languages · 1,240 strings · 9,800 words",
    );
    expect(screen.getByText("Counted on the project's latest sync or upload.")).toBeTruthy();
    expect(sources.preview).toHaveBeenCalledWith(
      { organizationSlug: "acme", projectId: "project-1", scope: DEFAULT_WORK_SCOPE },
      expect.anything(),
    );
  });

  it("asks for a project before it counts", () => {
    const { sources } = renderLine(
      workStepNode("translate", "action.machine_translate", { scope: DEFAULT_WORK_SCOPE }),
    );

    expect(screen.getByText("Choose a project to see how much this covers.")).toBeTruthy();
    expect(sources.preview).not.toHaveBeenCalled();
  });

  it("says so quietly when the count fails", async () => {
    const sources = fakeWorkWhatSources();
    sources.preview = vi.fn(async () => {
      throw new Error("offline");
    });
    renderLine(TRANSLATE, { sources });

    expect(await screen.findByText("Couldn't count this.")).toBeTruthy();
  });

  it("changes the files to every file in the project", async () => {
    const { onChange, user } = renderLine(TRANSLATE);

    await user.click(screen.getByRole("button", { name: /^Files:/ }));
    await user.click(await screen.findByRole("radio", { name: /Every file in the project/ }));

    expect(lastScope(onChange)).toEqual({ ...DEFAULT_WORK_SCOPE, files: { mode: "project" } });
    expect(screen.getByRole("button", { name: "Files: every file in the project" })).toBeTruthy();
  });

  it("writes patterns and waits for one before it counts", async () => {
    const { onChange, sources, user } = renderLine(TRANSLATE);
    await screen.findByTestId("vw-what-count");
    vi.mocked(sources.preview).mockClear();

    await user.click(screen.getByRole("button", { name: /^Files:/ }));
    await user.click(await screen.findByRole("radio", { name: "Files matching patterns" }));
    expect(screen.getByText("Finish choosing to see how much this covers.")).toBeTruthy();

    await user.type(screen.getByRole("textbox", { name: "Pattern 1" }), "docs/**");
    expect(lastScope(onChange)).toEqual({
      ...DEFAULT_WORK_SCOPE,
      files: { mode: "patterns", patterns: ["docs/**"] },
    });
    // One request for the finished pattern, not one per key.
    await waitFor(() => expect(sources.preview).toHaveBeenCalledTimes(1));
  });

  it("picks files from the project's list", async () => {
    const { onChange, user } = renderLine(TRANSLATE);

    await user.click(screen.getByRole("button", { name: /^Files:/ }));
    await user.click(await screen.findByRole("radio", { name: /Files I pick/ }));
    await user.click(await screen.findByRole("checkbox", { name: "locales/en/checkout.json" }));

    expect(lastScope(onChange)).toEqual({
      ...DEFAULT_WORK_SCOPE,
      files: { mode: "picked", sourceFileIds: ["file_checkout"] },
    });
    expect(screen.getByRole("button", { name: "Files: locales/en/checkout.json" })).toBeTruthy();
  });

  const pickedNode = (sourceFileIds: string[]) =>
    workStepNode("translate", "action.machine_translate", {
      projectId: "project-1",
      scope: { ...DEFAULT_WORK_SCOPE, files: { mode: "picked", sourceFileIds } },
    });

  it("offers to remove a picked file only when the whole file list says it is gone", async () => {
    const { onChange, user } = renderLine(pickedNode(["file_home", "file_gone"]));

    await user.click(screen.getByRole("button", { name: /^Files:/ }));
    expect(await screen.findByText("1 picked file is no longer in the project.")).toBeTruthy();
    expect(screen.queryByText(/Only the first/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Remove" }));

    expect(lastScope(onChange)).toEqual({
      ...DEFAULT_WORK_SCOPE,
      files: { mode: "picked", sourceFileIds: ["file_home"] },
    });
  });

  it("keeps a picked file the cut-off list does not reach, and says the list is cut off", async () => {
    const sources = fakeWorkWhatSources();
    sources.listFiles = vi.fn(async () => ({
      files: [{ sourceFileId: "file_home", path: "locales/en/home.json" }],
      complete: false,
    }));
    const { onChange, user } = renderLine(pickedNode(["file_home", "file_far"]), { sources });

    await user.click(screen.getByRole("button", { name: /^Files:/ }));
    expect(
      await screen.findByText(
        "Only the first 1,000 of this project's files are listed and searched.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("1 picked file is not in the files listed here. It stays picked."),
    ).toBeTruthy();
    expect(
      (screen.getByRole("checkbox", { name: "file_far" }) as HTMLButtonElement).getAttribute(
        "aria-checked",
      ),
    ).toBe("true");
    expect(screen.queryByText(/no longer in the project/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("offers only earlier steps with a What line for the same files, and counts that step's files", async () => {
    const translate = {
      ...TRANSLATE,
      data: {
        ...TRANSLATE.data,
        config: {
          ...TRANSLATE.data.config,
          scope: { ...DEFAULT_WORK_SCOPE, files: { mode: "project" } },
        },
      },
    } as VisualWorkflowRfNode;
    const { onChange, sources, user } = renderLine(
      workStepNode("task", "action.create_task", {
        projectId: "project-1",
        step: "edit",
        scope: DEFAULT_WORK_SCOPE,
      }),
      {
        others: [TRIGGER, translate, workStepNode("old", "action.machine_translate")],
        edges: [
          workStepEdge("trigger", "translate"),
          workStepEdge("translate", "old"),
          workStepEdge("old", "task"),
        ],
      },
    );

    expect(screen.getByTestId("vw-what-sentence").textContent).toBe(
      "Post-edit the files that started this run in all project languages, all strings",
    );
    await user.click(screen.getByRole("button", { name: /^Files:/ }));
    await user.click(
      await screen.findByRole("radio", { name: /The same files as an earlier step/ }),
    );

    expect(lastScope(onChange)).toEqual({
      ...DEFAULT_WORK_SCOPE,
      files: { mode: "step", nodeId: "translate" },
    });
    expect(
      screen.getByRole("button", { name: "Files: the same files as AI translate" }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(sources.preview).toHaveBeenLastCalledWith(
        expect.objectContaining({ scope: { ...DEFAULT_WORK_SCOPE, files: { mode: "project" } } }),
        expect.anything(),
      ),
    );
  });

  it("ticks project languages for only these and keeps them for all except these", async () => {
    const { onChange, user } = renderLine(TRANSLATE);

    await user.click(screen.getByRole("button", { name: /^Languages:/ }));
    await user.click(await screen.findByRole("radio", { name: "Only these" }));
    await user.click(await screen.findByRole("checkbox", { name: /Japanese/ }));
    expect(lastScope(onChange)).toEqual({
      ...DEFAULT_WORK_SCOPE,
      languages: { mode: "only", locales: ["ja"] },
    });

    await user.click(screen.getByRole("radio", { name: "All except these" }));
    expect(lastScope(onChange)).toEqual({
      ...DEFAULT_WORK_SCOPE,
      languages: { mode: "except", locales: ["ja"] },
    });
    expect(
      screen.getByRole("button", { name: "Languages: all languages except Japanese" }),
    ).toBeTruthy();
  });

  it("uses a language group and names it in the sentence", async () => {
    const sources = fakeWorkWhatSources([{ id: "group-1", name: "Tier 1", locales: ["fr", "de"] }]);
    const { onChange, user } = renderLine(TRANSLATE, { sources });

    await user.click(screen.getByRole("button", { name: /^Languages:/ }));
    await user.click(await screen.findByRole("radio", { name: "A language group" }));

    expect(lastScope(onChange)).toEqual({
      ...DEFAULT_WORK_SCOPE,
      languages: { mode: "group", groupId: "group-1" },
    });
    expect(screen.getByRole("button", { name: "Languages: the Tier 1 languages" })).toBeTruthy();
  });

  it("opens the language groups from the languages choices", async () => {
    const { user } = renderLine(TRANSLATE);

    await user.click(screen.getByRole("button", { name: /^Languages:/ }));
    await user.click(await screen.findByRole("button", { name: "Manage groups" }));

    expect(await screen.findByRole("dialog", { name: "Language groups" })).toBeTruthy();
  });

  it("narrows the strings by state, this sync, tags and key names", async () => {
    const { onChange, user } = renderLine(TRANSLATE);

    await user.click(screen.getByRole("button", { name: /^Strings:/ }));
    await user.click(await screen.findByRole("radio", { name: "Not translated yet" }));
    await user.click(
      screen.getByRole("checkbox", { name: "Only strings added or changed in this sync" }),
    );
    await user.type(screen.getByRole("textbox", { name: "With all of these tags" }), "legal, ui");
    await user.type(
      screen.getByRole("textbox", { name: "With one of these key names" }),
      "checkout.title",
    );

    expect(lastScope(onChange)).toEqual({
      ...DEFAULT_WORK_SCOPE,
      strings: {
        state: "untranslated",
        changedInBatch: true,
        tags: ["legal", "ui"],
        keys: ["checkout.title"],
      },
    });

    await user.click(
      screen.getByRole("checkbox", { name: "Only strings added or changed in this sync" }),
    );
    await user.clear(screen.getByRole("textbox", { name: "With all of these tags" }));
    expect(lastScope(onChange)).toEqual({
      ...DEFAULT_WORK_SCOPE,
      strings: { state: "untranslated", keys: ["checkout.title"] },
    });
  });

  it("gives Run QA files and languages only, and says it checks whole files", async () => {
    renderLine(
      workStepNode("qa", "action.run_qa", { projectId: "project-1", scope: DEFAULT_WORK_SCOPE }),
    );

    expect(screen.getByTestId("vw-what-sentence").textContent).toBe(
      "Check the files that started this run in all project languages",
    );
    expect(screen.queryByRole("button", { name: /^Strings:/ })).toBeNull();
    expect(screen.getByText(/QA checks whole files/)).toBeTruthy();
    expect((await screen.findByTestId("vw-what-count")).textContent).toBe("12 files · 4 languages");
  });

  it("marks the line when the workflow's check rejects it", () => {
    const sources = fakeWorkWhatSources();
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <IntlProvider locale="en" messages={{}}>
          <WorkspaceWorkWhatLine
            node={TRANSLATE}
            nodes={[TRIGGER, TRANSLATE]}
            edges={[]}
            stepTitle={stepTitle}
            sources={sources}
            invalid
            onChangeConfig={vi.fn()}
          />
        </IntlProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByRole("alert").textContent).toMatch(/cannot be used/);
  });
});

describe("WorkWhatConvertButton", () => {
  it("turns a step's file and languages into a What line that means the same", async () => {
    const { onChange, user } = renderLine(
      workStepNode("translate", "action.machine_translate", {
        projectId: "project-1",
        sourceFileId: "file_home",
        targetLocales: "fr, de",
      }),
    );

    expect(screen.queryByTestId("vw-what-sentence")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Work on several files or languages" }));

    expect(lastScope(onChange)).toEqual({
      files: { mode: "picked", sourceFileIds: ["file_home"] },
      languages: { mode: "only", locales: ["fr", "de"] },
      strings: { state: "all" },
    });
    expect(screen.getByTestId("vw-what-sentence").textContent).toMatch(/French and German/);
    expect(screen.queryByRole("button", { name: "Work on several files or languages" })).toBeNull();
  });
});

describe("Assign task with a What line", () => {
  const task = (patch: Record<string, unknown> = {}) =>
    workStepNode("review", "action.create_task", {
      projectId: "project-1",
      step: "edit",
      scope: DEFAULT_WORK_SCOPE,
      ...patch,
    });
  const earlier = {
    others: [
      TRIGGER,
      TRANSLATE,
      workStepNode("task", "action.create_task", { step: "translate", scope: DEFAULT_WORK_SCOPE }),
      workStepNode("qa", "action.run_qa", { scope: DEFAULT_WORK_SCOPE }),
    ],
    edges: [
      workStepEdge("trigger", "translate"),
      workStepEdge("translate", "task"),
      workStepEdge("task", "qa"),
      workStepEdge("qa", "review"),
    ],
    parts: "task" as const,
  };

  it("says how many tasks each way of dividing the work makes", async () => {
    const { onChange, user } = renderLine(task(), { parts: "task" });

    expect((await screen.findByTestId("vw-create-task-makes")).textContent).toBe("Makes 4 tasks");
    const split = screen.getByRole("radiogroup", { name: "One task for" });
    expect(
      within(split).getByRole("radio", { name: "Each language" }).getAttribute("aria-checked"),
    ).toBe("true");

    await user.click(within(split).getByRole("radio", { name: "Each file and language" }));
    expect(onChange.mock.lastCall![0]).toMatchObject({ split: "file_and_language" });
    expect(screen.getByTestId("vw-create-task-makes").textContent).toBe("Makes 48 tasks");

    await user.click(within(split).getByRole("radio", { name: "Everything together" }));
    expect(screen.getByTestId("vw-create-task-makes").textContent).toBe("Makes 1 task");
  });

  it("says the count is a ceiling when only some strings are chosen", async () => {
    renderLine(task({ scope: { ...DEFAULT_WORK_SCOPE, strings: { state: "untranslated" } } }), {
      parts: "task",
    });

    expect((await screen.findByTestId("vw-create-task-makes")).textContent).toBe(
      "Makes up to 4 tasks",
    );
  });

  it("says vendors get one task for each file, where a task would hold several files", async () => {
    const { user } = renderLine(task({ step: "translate", assignmentMode: "claim" }), {
      parts: "task",
    });
    expect(screen.getByText("Vendors get one task for each file.")).toBeTruthy();
    expect(
      screen.getByText(/can only be claimed by people who can work in the project/),
    ).toBeTruthy();

    await user.click(screen.getByRole("radio", { name: "Each file" }));
    expect(screen.queryByText("Vendors get one task for each file.")).toBeNull();
    expect(screen.queryByText(/can only be claimed/)).toBeNull();
  });

  it("waits for an earlier step that makes work, for the same file and language", async () => {
    const { onChange, user } = renderLine(task(), earlier);

    await user.click(screen.getByRole("combobox", { name: "Opens after" }));
    // Run QA makes no work to wait for.
    expect(screen.queryByRole("option", { name: /Run QA/ })).toBeNull();
    expect(
      screen.getByRole("option", { name: "After Assign task (Translate) is done" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("option", { name: "After AI translate is done" }));

    expect(onChange.mock.lastCall![0]).toMatchObject({
      afterJobId: "{{ nodes.translate.jobIds }}",
    });
    expect(
      screen.getByText("After AI translate is done, for the same file and language."),
    ).toBeTruthy();
  });

  it("keeps a typed value under Something else", async () => {
    const { onChange, user } = renderLine(task({ afterJobId: "{{ nodes.other.jobId }}" }), earlier);

    const box = screen.getByRole("textbox", { name: "Something else" });
    expect((box as HTMLInputElement).value).toBe("{{ nodes.other.jobId }}");

    await user.click(screen.getByRole("combobox", { name: "Opens after" }));
    await user.click(screen.getByRole("option", { name: "Straight away" }));
    expect(onChange.mock.lastCall![0]).toMatchObject({ afterJobId: "" });
    expect(screen.queryByRole("textbox", { name: "Something else" })).toBeNull();
  });
});
