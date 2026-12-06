"use client";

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
import { cn } from "@/lib/primitives/cn";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  VisualNodeConfig,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
  VisualWorkSplit,
} from "@/lib/visual-workflows/schema/types";

import {
  afterStepNodeId,
  afterStepTemplate,
  earlierWorkSteps,
  narrowsStrings,
  splitLabelMessage,
  taskCountForSplit,
} from "./work-what";
import { workWhatMessages as messages } from "./work-what.messages";
import { workStepName } from "./work-what-line";
import { useWorkStepCount, useWorkWhatSources, type WorkWhatSources } from "./work-what-sources";

type CreateTaskConfig = Extract<VisualNodeConfig, { kind: "action.create_task" }>;

const SPLITS: readonly VisualWorkSplit[] = ["language", "file", "file_and_language", "all"];

const SPLIT_HINTS = {
  language: messages.splitLanguageHint,
  file: messages.splitFileHint,
  file_and_language: messages.splitFileAndLanguageHint,
  all: messages.splitAllHint,
} as const;

/**
 * How an Assign task step with a What line divides its work into tasks, how many tasks that makes
 * of what the line covers now, and where the tasks are still opened one per file.
 */
export function TaskSplitField({
  config,
  nodes,
  organizationSlug,
  onChangeConfig,
  sources: sourcesOverride,
}: {
  config: CreateTaskConfig;
  nodes: readonly VisualWorkflowRfNode[];
  organizationSlug?: string;
  onChangeConfig: (config: VisualNodeConfig) => void;
  sources?: WorkWhatSources;
}) {
  const intl = useIntl();
  const sources = useWorkWhatSources(sourcesOverride);
  const count = useWorkStepCount({ config, nodes, organizationSlug, sources });
  if (!config.scope) return null;
  const split = config.split ?? "language";
  // One task holds all its files, except for a vendor, who gets one for each file
  // (`scoped-localization-actions.ts`).
  const groupsFiles = split === "language" || split === "all";

  return (
    <div className="grid gap-1.5">
      <Label id="vw-create-task-split-label">
        <FormattedMessage {...messages.splitLabel} />
      </Label>
      <div
        role="radiogroup"
        aria-labelledby="vw-create-task-split-label"
        className="flex flex-wrap gap-1.5"
      >
        {SPLITS.map((value) => (
          <Button
            key={value}
            type="button"
            role="radio"
            aria-checked={value === split}
            variant={value === split ? "default" : "outline"}
            size="sm"
            onClick={() => onChangeConfig({ ...config, split: value })}
          >
            <FormattedMessage {...splitLabelMessage(value)} />
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        <FormattedMessage {...SPLIT_HINTS[split]} />
      </p>
      {count?.status === "ready" ? (
        <p
          data-testid="vw-create-task-makes"
          className={cn(
            "text-xs font-medium text-foreground",
            count.stale && "text-muted-foreground",
          )}
        >
          {intl.formatMessage(
            // A file or language with none of the chosen strings gets no task, so the count is a ceiling.
            narrowsStrings(config.scope.strings) ? messages.makesTasksAtMost : messages.makesTasks,
            { count: taskCountForSplit(split, count.preview.counts) },
          )}
        </p>
      ) : null}
      {groupsFiles ? (
        <p className="text-xs text-muted-foreground">
          <FormattedMessage {...messages.perFileVendor} />
        </p>
      ) : null}
    </div>
  );
}

/**
 * Under Who, for tasks people claim or one of them is given: who may take a task that covers
 * several files.
 */
export function TaskClaimAccessNote({ config }: { config: CreateTaskConfig }) {
  const mode = config.assignmentMode;
  if (!config.scope || (mode !== "claim" && mode !== "auto")) return null;
  if (config.split === "file" || config.split === "file_and_language") return null;
  return (
    <p className="text-xs text-muted-foreground">
      <FormattedMessage {...messages.claimAccessNote} />
    </p>
  );
}

const AFTER_NONE = "__none__";
const AFTER_CUSTOM = "__custom__";

/**
 * What an Assign task step's tasks wait for, when the step has a What line: nothing, an earlier
 * work step (each task then waits for that step's work on the same file and language), or a job
 * named by a typed value.
 */
export function TaskOpensAfterField({
  node,
  config,
  nodes,
  edges,
  stepTitle,
  invalid = false,
  onChangeConfig,
}: {
  node: VisualWorkflowRfNode;
  config: CreateTaskConfig;
  nodes: readonly VisualWorkflowRfNode[];
  edges: readonly VisualWorkflowRfEdge[];
  stepTitle: (nodeId: string) => string;
  invalid?: boolean;
  onChangeConfig: (config: VisualNodeConfig) => void;
}) {
  const intl = useIntl();
  const value = config.afterJobId ?? "";
  // Only steps that make jobs can be waited for.
  const steps = earlierWorkSteps(node.id, nodes, edges).filter(
    (step) =>
      step.data.config.kind === "action.machine_translate" ||
      step.data.config.kind === "action.create_task",
  );
  const waitedId = afterStepNodeId(value);
  const waited = waitedId ? steps.find((step) => step.id === waitedId) : undefined;
  // "Something else" stays chosen while its box is still empty.
  const [custom, setCustom] = useState(false);
  const selected = waited ? waited.id : value.trim() || custom ? AFTER_CUSTOM : AFTER_NONE;
  const items = [
    { value: AFTER_NONE, label: intl.formatMessage(messages.afterNone) },
    ...steps.map((step) => ({
      value: step.id,
      label: intl.formatMessage(messages.afterStep, {
        step: workStepName(intl, step, stepTitle),
      }),
    })),
    { value: AFTER_CUSTOM, label: intl.formatMessage(messages.afterCustom) },
  ];

  return (
    <div className="grid gap-1.5">
      <Label htmlFor="vw-task-after-step">
        <FormattedMessage {...messages.afterLabel} />
      </Label>
      <Select
        value={selected}
        items={items}
        onValueChange={(next) => {
          if (!next || next === selected) return;
          setCustom(next === AFTER_CUSTOM);
          onChangeConfig({
            ...config,
            afterJobId:
              next === AFTER_NONE || next === AFTER_CUSTOM ? "" : afterStepTemplate(String(next)),
          });
        }}
      >
        <SelectTrigger
          id="vw-task-after-step"
          className="w-full"
          aria-invalid={invalid || undefined}
        >
          <SelectValue>{items.find((item) => item.value === selected)?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} label={item.label}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {selected === AFTER_CUSTOM ? (
        <Input
          value={value}
          className="font-mono text-sm"
          spellCheck={false}
          aria-label={intl.formatMessage(messages.afterCustom)}
          placeholder="{{ nodes.create_task.jobId }}"
          onChange={(event) => onChangeConfig({ ...config, afterJobId: event.target.value })}
        />
      ) : (
        <p className="text-xs text-muted-foreground">
          {waited
            ? intl.formatMessage(messages.afterStepHint, {
                step: workStepName(intl, waited, stepTitle),
              })
            : intl.formatMessage(messages.afterNoneHint)}
        </p>
      )}
    </div>
  );
}
