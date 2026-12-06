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
import { describe, expect, it } from "vite-plus/test";

import type { VisualWorkflowExecutionContext } from "./context";
import {
  evaluateVisualWorkflowCondition,
  resolveVisualWorkflowCollection,
  resolveVisualWorkflowTemplate,
} from "./expressions";

const context: VisualWorkflowExecutionContext = {
  trigger: {
    count: 3,
    ready: true,
    nothing: null,
    targetLocales: ["fr-FR", "de-DE"],
    numbers: [1, 2, 3],
    empty: [],
    batch: { id: "batch_1", branch: "main" },
    files: [
      { name: "a.json", path: "src/a.json", isNew: true },
      { name: "b.json", path: "src/b.json", isNew: false },
      { name: "c.json", path: "src/c.json" },
    ],
  },
  nodes: {
    tasks: {
      tasks: [
        { language: "fr-FR", assigneeName: "Ana", languages: ["fr-FR", "fr-CA"] },
        { language: "de-DE", assigneeName: null },
      ],
      text: "{{ trigger.count }}",
    },
  },
};

const render = (template: string) => resolveVisualWorkflowTemplate(template, context);
const renderJoined = (template: string) =>
  resolveVisualWorkflowTemplate(template, context, { arrays: "joined" });

describe("resolveVisualWorkflowTemplate", () => {
  it("prints text, numbers and booleans as before, and null as nothing", () => {
    expect(render("{{ trigger.count }} files, ready: {{trigger.ready}}{{ trigger.nothing }}")).toBe(
      "3 files, ready: true",
    );
  });

  it("prints an object, a list of objects and an empty list as JSON, as before", () => {
    expect(render("{{ trigger.batch }}")).toBe('{"id":"batch_1","branch":"main"}');
    expect(render("{{ nodes.tasks.tasks }}")).toBe(JSON.stringify(context.nodes.tasks!.tasks));
    expect(render("{{ trigger.empty }}")).toBe("[]");
  });

  it("prints a list of plain values as JSON by default, as before", () => {
    expect(render('{"locales": {{ trigger.targetLocales }}}')).toBe(
      '{"locales": ["fr-FR","de-DE"]}',
    );
    expect(render("{{ trigger.numbers }}")).toBe("[1,2,3]");
    // A comparison written against the JSON form keeps matching.
    expect(
      evaluateVisualWorkflowCondition('{{ trigger.targetLocales }} == ["fr-FR","de-DE"]', context),
    ).toBe(true);
  });

  it("joins a list of plain values by a comma for text a person reads", () => {
    expect(renderJoined("Languages: {{ trigger.targetLocales }}")).toBe("Languages: fr-FR, de-DE");
    expect(renderJoined("{{ trigger.numbers }}")).toBe("1, 2, 3");
    expect(renderJoined("{{ trigger.empty }}")).toBe("[]");
    expect(renderJoined("{{ trigger.batch }}")).toBe('{"id":"batch_1","branch":"main"}');
  });

  it("still stops on a reference no run can read", () => {
    expect(() => render("{{ trigger.missing }}")).toThrow("missing_workflow_input");
    expect(() => render("{{ item.name }}")).toThrow("missing_workflow_input");
    expect(() => render("{{/each}}")).toThrow("missing_workflow_input");
  });

  it("does not read a printed value again as a template", () => {
    expect(render("{{ nodes.tasks.text }}")).toBe("{{ trigger.count }}");
  });

  describe("list blocks", () => {
    it("repeats the inner text for each item, one per line", () => {
      expect(
        render(
          "Files:\n{{#each trigger.files}}\n- {{ item.name }} ({{ item.path }})\n{{/each}}\nDone",
        ),
      ).toBe("Files:\n- a.json (src/a.json)\n- b.json (src/b.json)\n- c.json (src/c.json)\nDone");
    });

    it("puts each item on its own line when the block is written on one line", () => {
      expect(render("{{#each trigger.targetLocales}}* {{ item }}{{/each}}")).toBe(
        "* fr-FR\n* de-DE",
      );
    });

    it("stops at the limit and counts the rest", () => {
      expect(render("{{#each trigger.files limit=2}}{{ item.name }}{{/each}}")).toBe(
        "a.json\nb.json\nand 1 more",
      );
      expect(render("{{#each trigger.files limit=3}}{{ item.name }}{{/each}}")).toBe(
        "a.json\nb.json\nc.json",
      );
    });

    it("prints ten items when no limit is named", () => {
      const many: VisualWorkflowExecutionContext = {
        trigger: { list: Array.from({ length: 14 }, (_, index) => index + 1) },
        nodes: {},
      };
      expect(resolveVisualWorkflowTemplate("{{#each trigger.list}}{{ item }}{{/each}}", many)).toBe(
        "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\nand 4 more",
      );
    });

    it("prints a field an item lacks as nothing, and a list field joined in a message", () => {
      expect(
        renderJoined(
          "{{#each nodes.tasks.tasks}}{{ item.language }} → {{ item.assigneeName }}{{ item.gone }} [{{ item.languages }}]{{/each}}",
        ),
      ).toBe("fr-FR → Ana [fr-FR, fr-CA]\nde-DE →  []");
      // Outside a message the list field keeps its JSON form.
      expect(render("{{#each nodes.tasks.tasks limit=1}}{{ item.languages }}{{/each}}")).toBe(
        '["fr-FR","fr-CA"]\nand 1 more',
      );
    });

    it("reads the trigger and earlier steps inside a block", () => {
      expect(
        render("{{#each trigger.targetLocales}}{{ item }} of {{ trigger.count }}{{/each}}"),
      ).toBe("fr-FR of 3\nde-DE of 3");
    });

    it("prints nothing for an empty list and stops on a list that is not there", () => {
      expect(render("A{{#each trigger.empty}}{{ item }}{{/each}}B")).toBe("AB");
      expect(render("A{{#each trigger.nothing}}{{ item }}{{/each}}B")).toBe("AB");
      expect(() => render("{{#each trigger.missing}}{{ item }}{{/each}}")).toThrow(
        "missing_workflow_input",
      );
    });

    it("renders several blocks in one template", () => {
      expect(
        render(
          "{{#each trigger.targetLocales}}{{ item }}{{/each}}\n--\n{{#each trigger.numbers limit=1}}{{ item }}{{/each}}",
        ),
      ).toBe("fr-FR\nde-DE\n--\n1\nand 2 more");
    });
  });
});

describe("values read rather than printed", () => {
  it("gives a Loop the list itself", () => {
    expect(resolveVisualWorkflowCollection("{{ trigger.targetLocales }}", context)).toEqual([
      "fr-FR",
      "de-DE",
    ]);
    expect(resolveVisualWorkflowCollection('["a","b"]', context)).toEqual(["a", "b"]);
  });

  it("compares printed values in a condition as before", () => {
    expect(evaluateVisualWorkflowCondition("{{ trigger.count }} > 2", context)).toBe(true);
    expect(evaluateVisualWorkflowCondition("{{ trigger.batch.branch }} == main", context)).toBe(
      true,
    );
  });
});
