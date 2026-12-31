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
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Grid } from "@/components/ui/layout/grid";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SortableArrows,
  SortableDetails,
  SortableHandle,
  SortableList,
} from "@/components/ui/sortable-list";
import { Textarea } from "@/components/ui/textarea";
import { createTextInputId } from "@/lib/visual-workflows/catalog/node-catalog";
import type {
  VisualConcatenateSegment,
  VisualNodeConfig,
  VisualTextMissingBehavior,
  WorkflowValueType,
} from "@/lib/visual-workflows/schema/types";

import { settingUpStepsMessages as messages } from "./setting-up-steps.messages";
import {
  WorkflowBoundField,
  type BoundPort,
} from "@/packages/workflows/using-earlier-steps/bound-field";

const VALUE_TYPES: WorkflowValueType[] = [
  "string",
  "number",
  "boolean",
  "object",
  "array",
  "unknown",
];
const MISSING_BEHAVIORS: VisualTextMissingBehavior[] = ["required", "optional", "fallback"];

export type TextConnectedInput = {
  port: BoundPort;
  invalid: boolean;
};

function MoveAndRemoveButtons({
  canRemove = true,
  label,
  onRemove,
}: {
  canRemove?: boolean;
  label: string;
  onRemove: () => void;
}) {
  const intl = useIntl();
  return (
    <Row spacing="0" alignX="end" width="auto">
      <SortableArrows />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        disabled={!canRemove}
        aria-label={intl.formatMessage(messages.removeTextEntry, { label })}
        onClick={onRemove}
      >
        <TrashIcon />
      </Button>
    </Row>
  );
}

function MissingBehaviorFields({
  behavior,
  fallback,
  id,
  index,
  onChange,
}: {
  behavior: VisualTextMissingBehavior;
  fallback?: string;
  id: string;
  index: number;
  onChange: (behavior: VisualTextMissingBehavior, fallback?: string) => void;
}) {
  const intl = useIntl();
  return (
    <Box display="grid" spacing="1u">
      <Select
        value={behavior}
        onValueChange={(value) => {
          if (!MISSING_BEHAVIORS.includes(value as VisualTextMissingBehavior)) return;
          const next = value as VisualTextMissingBehavior;
          onChange(next, next === "fallback" ? (fallback ?? "") : undefined);
        }}
      >
        <SelectTrigger aria-label={intl.formatMessage(messages.textMissingBehavior, { index })}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="required">
            <FormattedMessage {...messages.textMissingRequired} />
          </SelectItem>
          <SelectItem value="optional">
            <FormattedMessage {...messages.textMissingOptional} />
          </SelectItem>
          <SelectItem value="fallback">
            <FormattedMessage {...messages.textMissingFallback} />
          </SelectItem>
        </SelectContent>
      </Select>
      {behavior === "fallback" ? (
        <Input
          id={`${id}-fallback`}
          aria-label={intl.formatMessage(messages.textFallbackValue, { index })}
          value={fallback ?? ""}
          onChange={(event) => onChange("fallback", event.target.value)}
        />
      ) : null}
    </Box>
  );
}

export function TextTemplateConfig({
  config,
  connectedInput,
  onChange,
}: {
  config: Extract<VisualNodeConfig, { kind: "logic.text_template" }>;
  connectedInput: (portId: string) => TextConnectedInput;
  onChange: (config: Extract<VisualNodeConfig, { kind: "logic.text_template" }>) => void;
}) {
  const intl = useIntl();
  return (
    <Box display="grid" spacing="1.5u">
      <Box display="grid" spacing="1u">
        <Label htmlFor="vw-text-template">
          <FormattedMessage {...messages.textTemplateValue} />
        </Label>
        <Textarea
          id="vw-text-template"
          value={config.template}
          placeholder={intl.formatMessage(messages.templatePlaceholder, { token: "{{name}}" })}
          onChange={(event) => onChange({ ...config, template: event.target.value })}
        />
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.textTemplateHint} />
        </Text>
      </Box>
      <Label>
        <FormattedMessage {...messages.textPlaceholders} />
      </Label>
      <SortableList
        folds
        spacing="1u"
        items={config.placeholders}
        keyOf={(entry) => entry.id}
        nameOf={(entry, index) => entry.name || String(index + 1)}
        onReorder={(placeholders) => onChange({ ...config, placeholders })}
      >
        {(placeholder, index) => {
          const portId = `value.${placeholder.id}`;
          const connected = connectedInput(portId);
          return (
            <Box display="grid" spacing="1u" borderRadius="standard" border="standard" padding="1u">
              <Row spacing="0.5u" alignY="center" width="auto">
                <SortableHandle />
                <Grid columns={["fill", "7rem"]} spacing="1u">
                  <Input
                    aria-label={intl.formatMessage(messages.textPlaceholderName, {
                      index: index + 1,
                    })}
                    value={placeholder.name}
                    aria-invalid={connected.invalid || undefined}
                    onChange={(event) =>
                      onChange({
                        ...config,
                        placeholders: config.placeholders.map((entry, entryIndex) =>
                          entryIndex === index ? { ...entry, name: event.target.value } : entry,
                        ),
                      })
                    }
                  />
                  <Select
                    value={placeholder.type}
                    onValueChange={(type) => {
                      if (!VALUE_TYPES.includes(type as WorkflowValueType)) return;
                      onChange({
                        ...config,
                        placeholders: config.placeholders.map((entry, entryIndex) =>
                          entryIndex === index
                            ? { ...entry, type: type as WorkflowValueType }
                            : entry,
                        ),
                      });
                    }}
                  >
                    <SelectTrigger
                      aria-label={intl.formatMessage(messages.textPlaceholderType, {
                        index: index + 1,
                      })}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {VALUE_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Grid>
              </Row>
              <SortableDetails>
                <MissingBehaviorFields
                  id={`vw-placeholder-${placeholder.id}`}
                  index={index + 1}
                  behavior={placeholder.missingBehavior}
                  fallback={placeholder.fallback}
                  onChange={(missingBehavior, fallback) =>
                    onChange({
                      ...config,
                      placeholders: config.placeholders.map((entry, entryIndex) => {
                        if (entryIndex !== index) return entry;
                        const { fallback: _removed, ...withoutFallback } = entry;
                        return {
                          ...withoutFallback,
                          missingBehavior,
                          ...(missingBehavior === "fallback" ? { fallback: fallback ?? "" } : {}),
                        };
                      }),
                    })
                  }
                />
                <WorkflowBoundField
                  id={`vw-text-value-${placeholder.id}`}
                  label={placeholder.name}
                  value=""
                  onChange={() => {}}
                  editable={false}
                  invalid={connected.invalid}
                  port={connected.port}
                />
                <MoveAndRemoveButtons
                  label={placeholder.name || String(index + 1)}
                  onRemove={() =>
                    onChange({
                      ...config,
                      placeholders: config.placeholders.filter(
                        (_, entryIndex) => entryIndex !== index,
                      ),
                    })
                  }
                />
              </SortableDetails>
            </Box>
          );
        }}
      </SortableList>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={config.placeholders.length >= 32}
        onClick={() =>
          onChange({
            ...config,
            placeholders: [
              ...config.placeholders,
              {
                id: createTextInputId(),
                name: `value${config.placeholders.length + 1}`,
                type: "string",
                missingBehavior: "required",
              },
            ],
          })
        }
      >
        <PlusIcon />
        <FormattedMessage {...messages.addTextPlaceholder} />
      </Button>
    </Box>
  );
}

export function ConcatenateConfig({
  config,
  connectedInput,
  onChange,
}: {
  config: Extract<VisualNodeConfig, { kind: "logic.concatenate" }>;
  connectedInput: (portId: string) => TextConnectedInput;
  onChange: (config: Extract<VisualNodeConfig, { kind: "logic.concatenate" }>) => void;
}) {
  const intl = useIntl();
  const segmentName = (segment: VisualConcatenateSegment, index: number) =>
    segment.kind === "literal"
      ? intl.formatMessage(messages.literalSegment, { number: index + 1 })
      : segment.name;
  const updateSegment = (index: number, segment: VisualConcatenateSegment) =>
    onChange({
      ...config,
      segments: config.segments.map((entry, entryIndex) =>
        entryIndex === index ? segment : entry,
      ),
    });
  return (
    <Box display="grid" spacing="1.5u">
      <Box display="grid" spacing="1u">
        <Label htmlFor="vw-concatenate-separator">
          <FormattedMessage {...messages.concatenateSeparator} />
        </Label>
        <Input
          id="vw-concatenate-separator"
          value={config.separator}
          onChange={(event) => onChange({ ...config, separator: event.target.value })}
        />
      </Box>
      <Label>
        <FormattedMessage {...messages.concatenateSegments} />
      </Label>
      <SortableList
        folds
        spacing="1u"
        items={config.segments}
        keyOf={(entry) => entry.id}
        nameOf={segmentName}
        onReorder={(segments) => onChange({ ...config, segments })}
      >
        {(segment, index) => {
          const connected =
            segment.kind === "input" ? connectedInput(`value.${segment.id}`) : undefined;
          return (
            <Box display="grid" spacing="1u" borderRadius="standard" border="standard" padding="1u">
              <Row spacing="0.5u" alignY="center" width="auto">
                <SortableHandle />
                <Select
                  value={segment.kind}
                  onValueChange={(kind) => {
                    if (kind === "literal")
                      updateSegment(index, { id: segment.id, kind, value: "" });
                    if (kind === "input")
                      updateSegment(index, {
                        id: segment.id,
                        kind,
                        name: `Value ${index + 1}`,
                        type: "string",
                        missingBehavior: "required",
                      });
                  }}
                >
                  <SelectTrigger
                    aria-label={intl.formatMessage(messages.concatenateSegmentKind, {
                      index: index + 1,
                    })}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="literal">
                      <FormattedMessage {...messages.concatenateLiteral} />
                    </SelectItem>
                    <SelectItem value="input">
                      <FormattedMessage {...messages.concatenateInput} />
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Row>
              <SortableDetails>
                {segment.kind === "literal" ? (
                  <Textarea
                    aria-label={intl.formatMessage(messages.concatenateLiteralValue, {
                      index: index + 1,
                    })}
                    value={segment.value}
                    onChange={(event) =>
                      updateSegment(index, { ...segment, value: event.target.value })
                    }
                  />
                ) : (
                  <>
                    <Grid columns={["fill", "7rem"]} spacing="1u">
                      <Input
                        aria-label={intl.formatMessage(messages.concatenateInputName, {
                          index: index + 1,
                        })}
                        value={segment.name}
                        aria-invalid={connected?.invalid || undefined}
                        onChange={(event) =>
                          updateSegment(index, { ...segment, name: event.target.value })
                        }
                      />
                      <Select
                        value={segment.type}
                        onValueChange={(type) => {
                          if (VALUE_TYPES.includes(type as WorkflowValueType)) {
                            updateSegment(index, { ...segment, type: type as WorkflowValueType });
                          }
                        }}
                      >
                        <SelectTrigger
                          aria-label={intl.formatMessage(messages.concatenateInputType, {
                            index: index + 1,
                          })}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {VALUE_TYPES.map((type) => (
                            <SelectItem key={type} value={type}>
                              {type}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Grid>
                    <MissingBehaviorFields
                      id={`vw-concatenate-${segment.id}`}
                      index={index + 1}
                      behavior={segment.missingBehavior}
                      fallback={segment.fallback}
                      onChange={(missingBehavior, fallback) => {
                        const { fallback: _removed, ...withoutFallback } = segment;
                        updateSegment(index, {
                          ...withoutFallback,
                          missingBehavior,
                          ...(missingBehavior === "fallback" ? { fallback: fallback ?? "" } : {}),
                        });
                      }}
                    />
                    {connected ? (
                      <WorkflowBoundField
                        id={`vw-concatenate-value-${segment.id}`}
                        label={segment.name}
                        value=""
                        onChange={() => {}}
                        editable={false}
                        invalid={connected.invalid}
                        port={connected.port}
                      />
                    ) : null}
                  </>
                )}
                <MoveAndRemoveButtons
                  canRemove={config.segments.length > 1}
                  label={segmentName(segment, index)}
                  onRemove={() =>
                    onChange({
                      ...config,
                      segments: config.segments.filter((_, entryIndex) => entryIndex !== index),
                    })
                  }
                />
              </SortableDetails>
            </Box>
          );
        }}
      </SortableList>
      <Grid columns={2} spacing="1u">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={config.segments.length >= 32}
          onClick={() =>
            onChange({
              ...config,
              segments: [
                ...config.segments,
                { id: createTextInputId(), kind: "literal", value: "" },
              ],
            })
          }
        >
          <PlusIcon />
          <FormattedMessage {...messages.addConcatenateLiteral} />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={config.segments.length >= 32}
          onClick={() =>
            onChange({
              ...config,
              segments: [
                ...config.segments,
                {
                  id: createTextInputId(),
                  kind: "input",
                  name: `Value ${config.segments.length + 1}`,
                  type: "string",
                  missingBehavior: "required",
                },
              ],
            })
          }
        >
          <PlusIcon />
          <FormattedMessage {...messages.addConcatenateInput} />
        </Button>
      </Grid>
    </Box>
  );
}
