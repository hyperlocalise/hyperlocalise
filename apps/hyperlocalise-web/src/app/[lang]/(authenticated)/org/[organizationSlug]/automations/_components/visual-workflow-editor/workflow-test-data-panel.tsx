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
import { useParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { isTriggerType } from "@/lib/visual-workflows/catalog/node-catalog";
import {
  exampleTestData,
  getTestDataFields,
  testDataFromOutput,
  withTestValue,
  type MissingTestValue,
  type VisualWorkflowTestFailure,
} from "@/lib/visual-workflows/editor/visual-workflow-test-data";
import { readWorkflowPath } from "@/lib/visual-workflows/runtime/bindings";
import { TEST_FAILURE_CODE } from "@/lib/visual-workflows/runtime/mock-executor";
import { resolveNodeErrorBehavior } from "@/lib/visual-workflows/runtime/node-options";
import type {
  VisualWorkflowRfNode,
  WorkflowOutputField,
} from "@/lib/visual-workflows/schema/types";

import { visualWorkflowEditorMessages as messages } from "./visual-workflow-editor.messages";
import { WorkflowJsonField } from "./workflow-data-panel";
import { WorkflowPastSyncPicker } from "./workflow-past-sync-picker";

const BOOLEAN_ITEMS = [
  { value: "true", label: "true" },
  { value: "false", label: "false" },
];

/** The value a box holds, or undefined when it is empty and so unset. */
function parseTextValue(field: WorkflowOutputField, text: string): unknown {
  if (text === "") return undefined;
  if (field.type === "number") {
    const number = Number(text);
    return Number.isNaN(number) ? text : number;
  }
  return text;
}

/** A box of no fixed type holds a list or an object when its text is one, and text otherwise. */
function parseUnknownValue(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return text;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return text;
  }
}

function TestValueField({
  field,
  value,
  missing,
  projects,
  onChange,
}: {
  field: WorkflowOutputField;
  value: unknown;
  missing?: MissingTestValue["reason"];
  projects: readonly { id: string; name: string }[];
  onChange: (value: unknown) => void;
}) {
  const intl = useIntl();
  const [jsonError, setJsonError] = useState(false);
  const id = `vw-test-${field.path}`;
  const invalid = jsonError || missing !== undefined;
  const label = (
    <FieldLabel htmlFor={id} className="flex items-baseline gap-1.5">
      <Text tagName="span" font="mono" size="xsmall">
        {field.path}
      </Text>
      <Text tagName="span" size="xsmall" weight="regular" tone="subtle">
        {field.type}
        {field.optional ? ` · ${intl.formatMessage(messages.testDataOptional)}` : null}
      </Text>
    </FieldLabel>
  );

  let control: ReactNode;
  if (field.path === "projectId" && projects.length > 0) {
    const items = projects.map((project) => ({ value: project.id, label: project.name }));
    const selected = items.find((item) => item.value === value);
    control = (
      <Select
        value={typeof value === "string" ? value : null}
        items={items}
        onValueChange={(next) => onChange(next ?? undefined)}
      >
        <SelectTrigger id={id} width="full" aria-invalid={invalid}>
          <SelectValue placeholder={intl.formatMessage(messages.testDataChooseProject)}>
            {selected?.label ?? (typeof value === "string" && value ? value : undefined)}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} label={item.label}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  } else if (field.type === "boolean") {
    control = (
      <Select
        value={typeof value === "boolean" ? String(value) : null}
        items={BOOLEAN_ITEMS}
        onValueChange={(next) => onChange(next === null ? undefined : next === "true")}
      >
        <SelectTrigger id={id} width="full" aria-invalid={invalid}>
          <SelectValue placeholder={intl.formatMessage(messages.testDataNotSet)} />
        </SelectTrigger>
        <SelectContent>
          {BOOLEAN_ITEMS.map((item) => (
            <SelectItem key={item.value} value={item.value} label={item.label}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  } else if (field.type === "array" || field.type === "object") {
    control = (
      <Textarea
        id={id}
        key={JSON.stringify(value)}
        font="mono"
        aria-invalid={invalid}
        defaultValue={value === undefined ? "" : JSON.stringify(value, null, 2)}
        onBlur={(event) => {
          const text = event.target.value.trim();
          if (text === "") {
            setJsonError(false);
            onChange(undefined);
            return;
          }
          try {
            const parsed: unknown = JSON.parse(text);
            const matches =
              field.type === "array"
                ? Array.isArray(parsed)
                : Boolean(parsed) && typeof parsed === "object" && !Array.isArray(parsed);
            if (!matches) throw new Error("test_value_type_mismatch");
            setJsonError(false);
            onChange(parsed);
          } catch {
            setJsonError(true);
          }
        }}
      />
    );
  } else {
    control = (
      <Input
        id={id}
        type={field.type === "number" ? "number" : "text"}
        aria-invalid={invalid}
        value={
          value === undefined
            ? ""
            : typeof value === "string"
              ? value
              : typeof value === "number"
                ? String(value)
                : JSON.stringify(value)
        }
        onChange={(event) => onChange(parseTextValue(field, event.target.value))}
        onBlur={(event) => {
          if (field.type !== "unknown") return;
          const parsed = parseUnknownValue(event.target.value);
          if (typeof parsed !== "string") onChange(parsed);
        }}
      />
    );
  }

  return (
    <Field data-invalid={invalid}>
      {label}
      {control}
      {jsonError ? (
        <FieldDescription>
          <FormattedMessage {...messages.testDataInvalidJson} />
        </FieldDescription>
      ) : missing ? (
        <FieldDescription>
          <FormattedMessage
            {...(missing === "required" ? messages.testDataNeeded : messages.testDataReadByStep)}
          />
        </FieldDescription>
      ) : null}
    </Field>
  );
}

/** A choice between two values, shown as a labelled select. */
function TestChoiceField<T extends string>({
  id,
  label,
  value,
  items,
  onChange,
}: {
  id: string;
  label: string;
  value: T;
  items: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        value={value}
        items={items as { value: T; label: string }[]}
        onValueChange={(next) => {
          if (next !== null) onChange(next as T);
        }}
      >
        <SelectTrigger id={id} width="full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} label={item.label}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

const FAILURE_EFFECT_MESSAGE = {
  stop: messages.testFailureStops,
  continue: messages.testFailureContinues,
  branch: messages.testFailureBranches,
} as const;

/**
 * A step's Test tab: the values it uses in a test run, one box per output pin. A trigger's values
 * are its sample event; another step's are what it returns in place of doing its work. A step that
 * calls out can instead run for real, and while it uses test data it can be set to fail.
 */
export function WorkflowTestDataPanel({
  node,
  value,
  missing,
  projects,
  onChange,
  runsForReal,
  onRunsForRealChange,
  failure,
  onFailureChange,
  organizationSlug,
  visualWorkflowId,
}: {
  node: VisualWorkflowRfNode;
  value: Record<string, unknown> | undefined;
  /** The values of this step a test run needs and does not have. */
  missing: readonly MissingTestValue[];
  projects: readonly { id: string; name: string }[];
  onChange: (value: Record<string, unknown>) => void;
  /** Whether test runs run this step for real; the choice is offered with its handler. */
  runsForReal?: boolean;
  onRunsForRealChange?: (real: boolean) => void;
  /** The error this step fails with in a test run, or undefined when it succeeds. */
  failure?: VisualWorkflowTestFailure;
  /** Offers the outcome choice; called with undefined when the step is set to succeed. */
  onFailureChange?: (failure: VisualWorkflowTestFailure | undefined) => void;
  /** The workspace and the saved workflow; read from the page's address when not given. */
  organizationSlug?: string;
  visualWorkflowId?: string;
}) {
  const intl = useIntl();
  const params = useParams<{ organizationSlug?: string; visualWorkflowId?: string }>();
  const workspaceSlug = organizationSlug ?? params?.organizationSlug;
  const workflowId = visualWorkflowId ?? params?.visualWorkflowId;
  const data = value ?? {};
  const triggerConfig = node.data.config;
  // A Source upload trigger can be tried with the files of a sync or upload that really happened.
  const pastSyncProjectId =
    triggerConfig.kind === "trigger.source_upload"
      ? (triggerConfig.projectId ?? (typeof data.projectId === "string" ? data.projectId : ""))
      : undefined;
  const fields = getTestDataFields(node);
  const lastRun = testDataFromOutput(node, node.data.lastOutput);
  const missingByPath = new Map(missing.map((entry) => [entry.path, entry.reason]));
  // A value another step reads that is not one of the step's pins has no box of its own.
  const unlistedMissing = missing.filter(
    (entry) => !fields.some((field) => field.path === entry.path),
  );
  const real = Boolean(onRunsForRealChange && runsForReal);
  const fails = !real && Boolean(onFailureChange && failure);

  return (
    <FieldGroup className="gap-4">
      {onRunsForRealChange ? (
        <TestChoiceField
          id={`vw-test-mode-${node.id}`}
          label={intl.formatMessage(messages.testRunModeLabel)}
          value={real ? "real" : "mocked"}
          items={[
            { value: "mocked", label: intl.formatMessage(messages.testRunModeMocked) },
            { value: "real", label: intl.formatMessage(messages.testRunModeReal) },
          ]}
          onChange={(next) => onRunsForRealChange(next === "real")}
        />
      ) : null}
      {real ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.testRunModeRealDescription} />
        </Text>
      ) : (
        <>
          {onFailureChange ? (
            <TestChoiceField
              id={`vw-test-outcome-${node.id}`}
              label={intl.formatMessage(messages.testOutcomeLabel)}
              value={fails ? "fails" : "succeeds"}
              items={[
                { value: "succeeds", label: intl.formatMessage(messages.testOutcomeSucceeds) },
                { value: "fails", label: intl.formatMessage(messages.testOutcomeFails) },
              ]}
              onChange={(next) => onFailureChange(next === "fails" ? (failure ?? {}) : undefined)}
            />
          ) : null}
          {fails && onFailureChange ? (
            <>
              <Text size="small" tone="subtle">
                <FormattedMessage
                  {...FAILURE_EFFECT_MESSAGE[resolveNodeErrorBehavior(node.data.config)]}
                />
              </Text>
              <Field>
                <FieldLabel htmlFor={`vw-test-failure-code-${node.id}`}>
                  <FormattedMessage {...messages.testFailureCode} />
                </FieldLabel>
                <Input
                  id={`vw-test-failure-code-${node.id}`}
                  value={failure?.code ?? ""}
                  placeholder={TEST_FAILURE_CODE}
                  font="mono"
                  onChange={(event) => onFailureChange({ ...failure, code: event.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`vw-test-failure-message-${node.id}`}>
                  <FormattedMessage {...messages.testFailureMessage} />
                </FieldLabel>
                <Input
                  id={`vw-test-failure-message-${node.id}`}
                  value={failure?.message ?? ""}
                  onChange={(event) => onFailureChange({ ...failure, message: event.target.value })}
                />
              </Field>
            </>
          ) : (
            <>
              <Text size="small" tone="subtle">
                <FormattedMessage
                  {...(isTriggerType(node.data.catalogType)
                    ? messages.testDataTriggerDescription
                    : messages.testDataActionDescription)}
                />
              </Text>
              <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onChange(exampleTestData(node, data))}
                >
                  <FormattedMessage {...messages.testDataFillExamples} />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!lastRun}
                  onClick={() => lastRun && onChange(lastRun)}
                >
                  <FormattedMessage {...messages.testDataUseLastRun} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={Object.keys(data).length === 0}
                  onClick={() => onChange({})}
                >
                  <FormattedMessage {...messages.testDataClear} />
                </Button>
              </Row>
              {pastSyncProjectId !== undefined && workspaceSlug ? (
                <WorkflowPastSyncPicker
                  organizationSlug={workspaceSlug}
                  projectId={pastSyncProjectId || undefined}
                  visualWorkflowId={workflowId}
                  onLoad={onChange}
                />
              ) : null}
              {fields.map((field) => (
                <TestValueField
                  key={field.path}
                  field={field}
                  value={readWorkflowPath(data, field.path.split("."))}
                  missing={missingByPath.get(field.path)}
                  projects={projects}
                  onChange={(next) => onChange(withTestValue(data, field.path, next))}
                />
              ))}
              {unlistedMissing.map((entry) => (
                <TestValueField
                  key={entry.path}
                  field={{ path: entry.path, type: "unknown", optional: true }}
                  value={undefined}
                  missing={entry.reason}
                  projects={projects}
                  onChange={(next) => onChange(withTestValue(data, entry.path, next))}
                />
              ))}
              <WorkflowJsonField
                label={intl.formatMessage(messages.testDataJson)}
                value={data}
                validate={(next) =>
                  Boolean(next) && typeof next === "object" && !Array.isArray(next)
                }
                onChange={(next) => onChange(next as Record<string, unknown>)}
              />
            </>
          )}
        </>
      )}
    </FieldGroup>
  );
}
