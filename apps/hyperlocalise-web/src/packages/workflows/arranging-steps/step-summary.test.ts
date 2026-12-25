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

import { createDefaultConfig } from "@/lib/visual-workflows/catalog/node-catalog";
import type { VisualNodeConfig } from "@/lib/visual-workflows/schema/types";

import { summarizeStep, type StepSummaryLookups } from "./step-summary";

const intl = createIntl({ locale: "en", messages: {} });

function lookups(overrides: Partial<StepSummaryLookups> = {}): StepSummaryLookups {
  return {
    stepName: (id) =>
      id === "for_each" ? "Loop" : id === "$trigger" ? "Source upload" : undefined,
    projectName: (id) => (id === "project-1" ? "Marketing site" : undefined),
    memberName: (id) => (id === "user_1" ? "Ana" : undefined),
    wiredFrom: () => undefined,
    ...overrides,
  };
}

function config<T extends VisualNodeConfig["kind"]>(kind: T) {
  return createDefaultConfig(kind) as Extract<VisualNodeConfig, { kind: T }>;
}

describe("summarizeStep", () => {
  it("lists a Source upload trigger's filters by name", () => {
    const summary = summarizeStep(
      intl,
      {
        kind: "trigger.source_upload",
        projectId: "project-1",
        uploads: "new",
        pathPatterns: ["locales/en/**"],
      },
      lookups(),
    );

    expect(summary.rows).toEqual([
      { label: "Project", value: "Marketing site" },
      { label: "Files", value: "locales/en/**" },
      { label: "Uploads", value: "New files only" },
    ]);
  });

  it("says on the card when a Slack or email step gathers its messages", () => {
    const slack = config("action.notify_slack");
    const subtitle = (send: typeof slack.send) =>
      summarizeStep(intl, { ...slack, send }, lookups()).subtitle;

    expect(subtitle(undefined)).toBe("Slack message");
    expect(subtitle({ mode: "each" })).toBe("Slack message");
    expect(subtitle({ mode: "gather", minutes: 5 })).toBe("One message per 5 min");
    expect(subtitle({ mode: "hourly" })).toBe("Hourly summary");
    expect(subtitle({ mode: "daily", hourUtc: 9 })).toBe("Daily summary");
    expect(
      summarizeStep(intl, { ...config("action.notify_email"), send: { mode: "hourly" } }, lookups())
        .subtitle,
    ).toBe("Hourly summary");
  });

  it("says a Slack channel still has to be chosen, and names the step that fills a setting", () => {
    const slack = { ...config("action.notify_slack"), channelId: "" };
    expect(summarizeStep(intl, slack, lookups()).rows[0]).toEqual({
      label: "Channel",
      value: "Choose a channel",
      needsChoice: true,
    });

    const wired = summarizeStep(
      intl,
      slack,
      lookups({
        wiredFrom: (port) =>
          port === "channelId" ? { step: "Pick assignee", field: "channelId" } : undefined,
      }),
    );
    expect(wired.rows[0]).toEqual({ label: "Channel", value: "From Pick assignee" });
  });

  it("names the tracker and the title of a step that creates an issue", () => {
    const issue = config("action.create_issue");
    expect(summarizeStep(intl, issue, lookups())).toEqual({
      subtitle: "No tracker picked",
      rows: [],
    });
    expect(
      summarizeStep(intl, { ...issue, tracker: "jira", title: "Late files" }, lookups()),
    ).toEqual({ subtitle: "Jira", rows: [{ label: "Title", value: "Late files" }] });
  });

  it("sums up Pick assignee rules and marks one that gives work to nobody", () => {
    const summary = summarizeStep(
      intl,
      {
        ...config("action.pick_assignee"),
        strategy: "least_busy",
        rules: [
          { id: "fr", name: "", locales: "fr", jobTypes: ["edit"], assigneeIds: ["a", "b"] },
          { id: "ja", name: "", locales: "ja", jobTypes: [], assigneeIds: [] },
        ],
        fallbackAssigneeIds: [],
      },
      lookups(),
    );

    expect(summary.subtitle).toBe("Least busy in each group");
    expect(summary.rows).toEqual([
      { label: "French · Post-edit", value: "2 people" },
      { label: "Japanese", value: "No one yet", needsChoice: true },
      { label: "Everyone else", value: "Stop" },
    ]);
  });

  it("names the model AI translate runs with", () => {
    const translate = config("action.machine_translate");
    expect(summarizeStep(intl, translate, lookups()).subtitle).toBe("Workspace default model");
    expect(
      summarizeStep(
        intl,
        { ...translate, model: { provider: "anthropic", id: "claude-opus-5" } },
        lookups(),
      ).subtitle,
    ).toBe("Claude Opus 5");
  });

  it("names the step that template text in a setting reads from", () => {
    const task = {
      ...config("action.create_task"),
      assigneeWorkosUserId: "{{ nodes.for_each.item }}",
    };
    expect(summarizeStep(intl, task, lookups()).rows[0]).toEqual({
      label: "Assignee",
      value: "From Loop",
    });
  });

  it("calls a loop over target locales a loop over languages", () => {
    expect(
      summarizeStep(
        intl,
        { kind: "logic.for_each", collection: "{{ nodes.machine_translate.targetLocales }}" },
        lookups(),
      ).subtitle,
    ).toBe("For each language");
    expect(
      summarizeStep(intl, { kind: "logic.for_each", collection: "" }, lookups()).subtitle,
    ).toBe("For each item");
  });

  it("lists the What line of a work step in place of its one file and languages", () => {
    const translate = {
      ...config("action.machine_translate"),
      scope: {
        files: { mode: "step" as const, nodeId: "for_each" },
        languages: { mode: "group" as const, groupId: "group-1" },
        strings: { state: "untranslated" as const },
      },
    };

    expect(
      summarizeStep(
        intl,
        translate,
        lookups({ languageGroupName: (id) => (id === "group-1" ? "Tier 1" : undefined) }),
      ).rows,
    ).toEqual([
      { label: "Files", value: "The same files as Loop", needsChoice: false },
      { label: "Languages", value: "The Tier 1 languages", needsChoice: false },
      { label: "Strings", value: "Strings not translated yet" },
      { label: "Translation memory", value: "On" },
    ]);
  });

  it("says how an Assign task step divides its work and who gets it", () => {
    const task = {
      ...config("action.create_task"),
      scope: {
        files: { mode: "trigger" as const },
        languages: { mode: "project" as const },
        strings: { state: "all" as const },
      },
      split: "file" as const,
      assignmentMode: "rules" as const,
    };

    expect(summarizeStep(intl, task, lookups()).rows).toEqual([
      { label: "Files", value: "From this run", needsChoice: false },
      { label: "Languages", value: "All languages", needsChoice: false },
      { label: "One task for", value: "Each file" },
      { label: "Assignee", value: "By rules" },
      { label: "Due", value: "No due date" },
    ]);
  });

  it("does not ask for one assignee when people claim the task", () => {
    const task = { ...config("action.create_task"), assignmentMode: "claim" as const };

    expect(summarizeStep(intl, task, lookups()).rows[0]).toEqual({
      label: "Assignee",
      value: "Whoever claims it",
    });
  });
});
