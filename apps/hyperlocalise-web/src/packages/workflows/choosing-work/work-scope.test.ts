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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import {
  createDefaultConfig,
  getVisualNodeDimensions,
} from "@/lib/visual-workflows/catalog/node-catalog";
import type {
  VisualCatalogType,
  VisualNodeConfig,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
  VisualWorkScope,
} from "@/lib/visual-workflows/schema/types";

import {
  afterStepNodeId,
  afterStepTemplate,
  countableScope,
  DEFAULT_WORK_SCOPE,
  describeFiles,
  describeLanguages,
  describeStrings,
  describeWorkWhatRows,
  earlierWorkSteps,
  scopeFromStepFields,
  taskCountForSplit,
  uncountableReason,
  withDefaultWorkScope,
  workStepProjectId,
} from "./work-scope";

const intl = createIntl({ locale: "en", messages: {} });

function step(
  id: string,
  type: VisualCatalogType,
  patch: Record<string, unknown> = {},
): VisualWorkflowRfNode {
  const config = { ...createDefaultConfig(type), ...patch } as VisualNodeConfig;
  return {
    id,
    type,
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions(type, config),
    data: { catalogType: type, config, runStatus: "idle" },
  };
}

function edge(source: string, target: string): VisualWorkflowRfEdge {
  return { id: `${source}-${target}`, source, target };
}

const lookups = {
  stepName: (id: string) => (id === "translate" ? "AI translate" : undefined),
  groupName: (id: string) => (id === "group-1" ? "Tier 1" : undefined),
};

describe("scopeFromStepFields", () => {
  it("keeps a picked file and listed languages", () => {
    const node = step("translate", "action.machine_translate", {
      sourceFileId: "file_1",
      targetLocales: "fr-FR, de",
    });

    expect(scopeFromStepFields(node)).toEqual({
      files: { mode: "picked", sourceFileIds: ["file_1"] },
      languages: { mode: "only", locales: ["fr-FR", "de"] },
      strings: { state: "all" },
    });
  });

  it("reads the trigger's file and an empty languages box as the run's files in every language", () => {
    const node = step("task", "action.create_task", {
      sourceFileId: "{{ trigger.sourceFileId }}",
      targetLocales: "",
    });

    expect(scopeFromStepFields(node)).toEqual(DEFAULT_WORK_SCOPE);
  });

  it("reads an empty file as the whole project where the step counted or checked all of it", () => {
    expect(scopeFromStepFields(step("progress", "action.check_progress")).files).toEqual({
      mode: "project",
    });
    expect(scopeFromStepFields(step("translate", "action.machine_translate")).files).toEqual({
      mode: "trigger",
    });
  });

  it("keeps values from earlier steps, typed or wired", () => {
    const node = step("task", "action.create_task", {
      sourceFileId: "{{ nodes.write.fileId }}",
    });
    node.data.inputs = {
      targetLocales: { kind: "reference", nodeId: "$trigger", path: ["targetLocales"] },
    };

    expect(scopeFromStepFields(node)).toEqual({
      files: { mode: "value", template: "{{ nodes.write.fileId }}" },
      languages: { mode: "value", template: "{{ trigger.targetLocales }}" },
      strings: { state: "all" },
    });
  });
});

describe("withDefaultWorkScope", () => {
  it("gives a work step a What line and leaves other steps alone", () => {
    const translate = withDefaultWorkScope(createDefaultConfig("action.machine_translate"));
    expect("scope" in translate && translate.scope).toEqual(DEFAULT_WORK_SCOPE);

    const slack = createDefaultConfig("action.notify_slack");
    expect(withDefaultWorkScope(slack)).toBe(slack);
  });
});

describe("countableScope", () => {
  const scope: VisualWorkScope = {
    files: { mode: "step", nodeId: "task" },
    languages: { mode: "only", locales: ["fr"] },
    strings: { state: "untranslated" },
  };

  it("follows the same files as an earlier step to that step's files, keeping its own languages", () => {
    const nodes = [
      step("translate", "action.machine_translate", {
        scope: { ...DEFAULT_WORK_SCOPE, files: { mode: "project" } },
      }),
      step("task", "action.create_task", {
        scope: { ...DEFAULT_WORK_SCOPE, files: { mode: "step", nodeId: "translate" } },
      }),
    ];

    expect(countableScope(scope, nodes)).toEqual({ ...scope, files: { mode: "project" } });
  });

  it("gives nothing when the earlier step is gone, has no What line, or points back", () => {
    expect(countableScope(scope, [])).toBeNull();
    expect(countableScope(scope, [step("task", "action.create_task")])).toBeNull();
    expect(
      countableScope(scope, [
        step("task", "action.create_task", {
          scope: { ...DEFAULT_WORK_SCOPE, files: { mode: "step", nodeId: "task" } },
        }),
      ]),
    ).toBeNull();
  });
});

describe("uncountableReason", () => {
  it("says a value is only known in a run and an empty choice is unfinished", () => {
    expect(uncountableReason(DEFAULT_WORK_SCOPE)).toBeNull();
    expect(
      uncountableReason({ ...DEFAULT_WORK_SCOPE, files: { mode: "value", template: "{{ x }}" } }),
    ).toBe("value");
    expect(
      uncountableReason({ ...DEFAULT_WORK_SCOPE, files: { mode: "patterns", patterns: [" "] } }),
    ).toBe("empty");
    expect(
      uncountableReason({ ...DEFAULT_WORK_SCOPE, languages: { mode: "only", locales: [] } }),
    ).toBe("empty");
    // "All except" nothing is every language.
    expect(
      uncountableReason({ ...DEFAULT_WORK_SCOPE, languages: { mode: "except", locales: [] } }),
    ).toBeNull();
  });
});

describe("workStepProjectId", () => {
  it("uses the step's project, or the trigger's when the step takes it from the trigger", () => {
    const trigger = step("trigger", "trigger.source_upload", { projectId: "project-1" });

    expect(
      workStepProjectId(createDefaultConfig("action.machine_translate"), [trigger]),
    ).toBeUndefined();
    expect(
      workStepProjectId(
        { ...createDefaultConfig("action.machine_translate"), projectId: "project-2" } as never,
        [trigger],
      ),
    ).toBe("project-2");
    expect(
      workStepProjectId(
        {
          ...createDefaultConfig("action.machine_translate"),
          projectId: "{{ trigger.projectId }}",
        } as never,
        [trigger],
      ),
    ).toBe("project-1");
    expect(
      workStepProjectId(
        {
          ...createDefaultConfig("action.machine_translate"),
          projectId: "{{ nodes.pick.projectId }}",
        } as never,
        [trigger],
      ),
    ).toBeUndefined();
  });
});

describe("earlierWorkSteps", () => {
  it("lists only steps before this one that have a What line", () => {
    const nodes = [
      step("trigger", "trigger.source_upload"),
      step("translate", "action.machine_translate", { scope: DEFAULT_WORK_SCOPE }),
      step("old", "action.machine_translate"),
      step("task", "action.create_task", { scope: DEFAULT_WORK_SCOPE }),
      step("later", "action.create_task", { scope: DEFAULT_WORK_SCOPE }),
    ];
    const edges = [
      edge("trigger", "translate"),
      edge("translate", "old"),
      edge("old", "task"),
      edge("task", "later"),
    ];

    expect(earlierWorkSteps("task", nodes, edges).map((node) => node.id)).toEqual(["translate"]);
  });
});

describe("taskCountForSplit", () => {
  it("counts tasks per language, file, both, or one for all", () => {
    const counts = { files: 12, languages: 4 };

    expect(taskCountForSplit("language", counts)).toBe(4);
    expect(taskCountForSplit("file", counts)).toBe(12);
    expect(taskCountForSplit("file_and_language", counts)).toBe(48);
    expect(taskCountForSplit("all", counts)).toBe(1);
    expect(taskCountForSplit("all", { files: 0, languages: 4 })).toBe(0);
  });
});

describe("Opens after", () => {
  it("writes and reads the wait for an earlier step's work", () => {
    expect(afterStepTemplate("machine_translate")).toBe("{{ nodes.machine_translate.jobIds }}");
    expect(afterStepNodeId("{{nodes.create_task_2.jobIds}}")).toBe("create_task_2");
    expect(afterStepNodeId("{{ nodes.create_task.jobId }}")).toBeUndefined();
    expect(afterStepNodeId("job_123")).toBeUndefined();
  });
});

describe("the sentence's parts", () => {
  it("names files", () => {
    expect(describeFiles(intl, { mode: "trigger" }, lookups)).toBe(
      "the files that started this run",
    );
    expect(describeFiles(intl, { mode: "step", nodeId: "translate" }, lookups)).toBe(
      "the same files as AI translate",
    );
    expect(describeFiles(intl, { mode: "step", nodeId: "gone" }, lookups)).toBe(
      "the same files as an earlier step",
    );
    expect(
      describeFiles(intl, { mode: "patterns", patterns: ["docs/**", "*.md", ""] }, lookups),
    ).toBe("files matching docs/** and 1 more pattern");
    expect(describeFiles(intl, { mode: "picked", sourceFileIds: ["a", "b"] }, lookups)).toBe(
      "2 files I picked",
    );
    expect(describeFiles(intl, { mode: "project" }, lookups)).toBe("every file in the project");
  });

  it("names languages", () => {
    expect(describeLanguages(intl, { mode: "project" }, lookups)).toBe("all project languages");
    expect(describeLanguages(intl, { mode: "only", locales: ["fr", "de"] }, lookups)).toBe(
      "French and German",
    );
    expect(
      describeLanguages(intl, { mode: "only", locales: ["fr", "de", "ja", "it", "es"] }, lookups),
    ).toBe("French, German, Japanese and 2 more");
    expect(describeLanguages(intl, { mode: "except", locales: ["ja"] }, lookups)).toBe(
      "all languages except Japanese",
    );
    expect(describeLanguages(intl, { mode: "group", groupId: "group-1" }, lookups)).toBe(
      "the Tier 1 languages",
    );
    expect(describeLanguages(intl, { mode: "except_group", groupId: "gone" }, lookups)).toBe(
      "all languages except a group",
    );
  });

  it("names strings with everything that narrows them", () => {
    expect(describeStrings(intl, { state: "all" })).toBe("all strings");
    expect(
      describeStrings(intl, {
        state: "untranslated",
        changedInBatch: true,
        tags: ["legal"],
        keys: ["a", "b"],
      }),
    ).toBe(
      "strings not translated yet · added or changed in this sync · tagged legal · 2 key names",
    );
  });
});

describe("describeWorkWhatRows", () => {
  it("lists nothing for a step without a What line", () => {
    expect(describeWorkWhatRows(intl, createDefaultConfig("action.create_task"), lookups)).toEqual(
      [],
    );
  });

  it("lists files, languages and how tasks are divided", () => {
    const config = {
      ...createDefaultConfig("action.create_task"),
      scope: DEFAULT_WORK_SCOPE,
    } as VisualNodeConfig;

    expect(describeWorkWhatRows(intl, config, lookups)).toEqual([
      { label: "Files", value: "From this run", needsChoice: false },
      { label: "Languages", value: "All languages", needsChoice: false },
      { label: "One task for", value: "Each language" },
    ]);
  });

  it("adds the strings when some are chosen and marks a part still to choose", () => {
    const config = {
      ...createDefaultConfig("action.machine_translate"),
      scope: {
        files: { mode: "picked", sourceFileIds: [] },
        languages: { mode: "only", locales: ["fr", "de", "ja"] },
        strings: { state: "all", changedInBatch: true },
      },
    } as VisualNodeConfig;

    expect(describeWorkWhatRows(intl, config, lookups)).toEqual([
      { label: "Files", value: "Files I pick", needsChoice: true },
      { label: "Languages", value: "French, German and 1 more", needsChoice: false },
      { label: "Strings", value: "Added or changed in this sync" },
    ]);
  });

  it("leaves strings off a QA step, which checks whole files", () => {
    const config = {
      ...createDefaultConfig("action.run_qa"),
      scope: { ...DEFAULT_WORK_SCOPE, strings: { state: "untranslated" } },
    } as VisualNodeConfig;

    expect(describeWorkWhatRows(intl, config, lookups).map((row) => row.label)).toEqual([
      "Files",
      "Languages",
    ]);
  });
});
