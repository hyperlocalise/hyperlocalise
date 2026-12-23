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
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  createVisualDecideInputId,
  VISUAL_DECIDE_LIMITS,
  VISUAL_DECIDE_RESERVED_IDS,
  type VisualDecideConfig,
  type VisualDecideInputType,
  type VisualDecideQuestion,
  type VisualDecideQuestionType,
} from "@/lib/visual-workflows/schema/decide-config";

import { decideNodeFieldsMessages as messages } from "./decide-node-fields.messages";
import { WorkflowBoundField, type BoundPort } from "./workflow-bound-field";

const BRANCH_NONE = "__none__";

/** Keeps an answer or option name usable as an output path: lowercase letters, digits, `_`. */
export function toDecideId(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^[^a-z]+/, "")
    .slice(0, VISUAL_DECIDE_LIMITS.idLength);
}

/** The first `<prefix>_<n>` not taken and not reserved. */
function nextDecideId(prefix: string, taken: readonly string[]): string {
  for (let index = taken.length + 1; ; index += 1) {
    const id = `${prefix}_${index}`;
    if (!taken.includes(id) && !VISUAL_DECIDE_RESERVED_IDS.has(id)) return id;
  }
}

/** A question of another type, keeping its id and instructions. */
export function convertDecideQuestion(
  question: VisualDecideQuestion,
  type: VisualDecideQuestionType,
): VisualDecideQuestion {
  const base = { id: question.id, instructions: question.instructions };
  switch (type) {
    case "boolean":
      return { ...base, type, trueCriteria: "", falseCriteria: "" };
    case "choice":
      return {
        ...base,
        type,
        options: [
          { id: "option_1", description: "" },
          { id: "option_2", description: "" },
        ],
      };
    case "score":
      return {
        ...base,
        type,
        levels: [{ description: "" }, { description: "" }, { description: "" }],
      };
  }
}

/** A threshold box's value: blank for none, otherwise a number clamped to its range. */
function parseThreshold(value: string, min: number): number | undefined {
  if (!value.trim()) return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) return undefined;
  return Math.min(1, Math.max(min, number));
}

export function DecideNodeFields({
  config,
  onChangeConfig,
  connectedInputProps,
  invalidFields,
}: {
  config: VisualDecideConfig;
  onChangeConfig: (config: VisualDecideConfig) => void;
  connectedInputProps: (portId: string) => { port: BoundPort; invalid: boolean };
  invalidFields: ReadonlySet<string>;
}) {
  const intl = useIntl();
  const questionTypeLabel: Record<VisualDecideQuestionType, string> = {
    boolean: intl.formatMessage(messages.typeBoolean),
    choice: intl.formatMessage(messages.typeChoice),
    score: intl.formatMessage(messages.typeScore),
  };
  const inputTypeLabel: Record<VisualDecideInputType, string> = {
    text: intl.formatMessage(messages.inputTypeText),
    media: intl.formatMessage(messages.inputTypeMedia),
  };

  const updateQuestion = (index: number, question: VisualDecideQuestion) => {
    const previous = config.questions[index];
    const questions = config.questions.map((entry, entryIndex) =>
      entryIndex === index ? question : entry,
    );
    let branchOn = config.branchOn;
    if (previous && branchOn === previous.id) {
      // The branch follows a renamed question, and stops when it becomes a Score.
      branchOn = question.type === "score" ? undefined : question.id;
    }
    onChangeConfig({ ...config, questions, branchOn });
  };

  const branchable = config.questions.filter((question) => question.type !== "score");

  return (
    <Box display="grid" spacing="2u">
      <Box display="grid" spacing="1u">
        <Label>
          <FormattedMessage {...messages.inputsLabel} />
        </Label>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.inputsHelp} />
        </Text>
        {config.inputs.map((decideInput, index) => {
          const portId = `value.${decideInput.id}`;
          const connected = connectedInputProps(portId);
          return (
            <Box
              key={decideInput.id}
              display="grid"
              spacing="1u"
              borderRadius="standard"
              border="standard"
              padding="1u"
            >
              <div className="grid grid-cols-[1fr_9rem_auto] gap-2">
                <Input
                  aria-label={intl.formatMessage(messages.inputName, { index: index + 1 })}
                  value={decideInput.name}
                  aria-invalid={invalidFields.has(`inputs.${index}.name`) || undefined}
                  onChange={(event) =>
                    onChangeConfig({
                      ...config,
                      inputs: config.inputs.map((entry, entryIndex) =>
                        entryIndex === index ? { ...entry, name: event.target.value } : entry,
                      ),
                    })
                  }
                />
                <Select
                  value={decideInput.type}
                  onValueChange={(type) => {
                    if (type !== "text" && type !== "media") return;
                    onChangeConfig({
                      ...config,
                      inputs: config.inputs.map((entry, entryIndex) =>
                        entryIndex === index ? { ...entry, type } : entry,
                      ),
                    });
                  }}
                >
                  <SelectTrigger
                    aria-label={intl.formatMessage(messages.inputType, { index: index + 1 })}
                  >
                    <SelectValue>{inputTypeLabel[decideInput.type]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="text">{inputTypeLabel.text}</SelectItem>
                    <SelectItem value="media">{inputTypeLabel.media}</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={intl.formatMessage(messages.removeInput, { index: index + 1 })}
                  disabled={config.inputs.length <= 1}
                  onClick={() =>
                    onChangeConfig({
                      ...config,
                      inputs: config.inputs.filter((_, entryIndex) => entryIndex !== index),
                    })
                  }
                >
                  <TrashIcon className="size-4" />
                </Button>
              </div>
              <WorkflowBoundField
                id={`vw-decide-input-${decideInput.id}`}
                label={decideInput.name}
                value={decideInput.value}
                multiline={decideInput.type === "text"}
                placeholder={intl.formatMessage(
                  decideInput.type === "text"
                    ? messages.inputTextPlaceholder
                    : messages.inputMediaPlaceholder,
                )}
                description={
                  decideInput.type === "media"
                    ? intl.formatMessage(messages.inputMediaHelp)
                    : undefined
                }
                invalid={connected.invalid}
                port={connected.port}
                onChange={(value) =>
                  onChangeConfig({
                    ...config,
                    inputs: config.inputs.map((entry, entryIndex) =>
                      entryIndex === index ? { ...entry, value } : entry,
                    ),
                  })
                }
              />
            </Box>
          );
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={config.inputs.length >= VISUAL_DECIDE_LIMITS.inputs}
          onClick={() =>
            onChangeConfig({
              ...config,
              inputs: [
                ...config.inputs,
                {
                  id: createVisualDecideInputId(),
                  name: `Input ${config.inputs.length + 1}`,
                  type: "text",
                  value: "",
                },
              ],
            })
          }
        >
          <PlusIcon className="size-4" />
          <FormattedMessage {...messages.addInput} />
        </Button>
      </Box>

      <Box display="grid" spacing="1u">
        <Label>
          <FormattedMessage {...messages.questionsLabel} />
        </Label>
        {config.questions.map((question, index) => (
          <DecideQuestionCard
            key={index}
            index={index}
            question={question}
            branches={config.branchOn === question.id}
            canRemove={config.questions.length > 1}
            invalidFields={invalidFields}
            typeLabel={questionTypeLabel}
            onChange={(next) => updateQuestion(index, next)}
            onRemove={() =>
              onChangeConfig({
                ...config,
                questions: config.questions.filter((_, entryIndex) => entryIndex !== index),
                branchOn: config.branchOn === question.id ? undefined : config.branchOn,
              })
            }
          />
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={config.questions.length >= VISUAL_DECIDE_LIMITS.questions}
          onClick={() =>
            onChangeConfig({
              ...config,
              questions: [
                ...config.questions,
                {
                  id: nextDecideId(
                    "question",
                    config.questions.map((entry) => entry.id),
                  ),
                  type: "boolean",
                  instructions: "",
                  trueCriteria: "",
                  falseCriteria: "",
                },
              ],
            })
          }
        >
          <PlusIcon className="size-4" />
          <FormattedMessage {...messages.addQuestion} />
        </Button>
      </Box>

      <Box display="grid" spacing="1u">
        <Label htmlFor="vw-decide-branch-on">
          <FormattedMessage {...messages.branchOnLabel} />
        </Label>
        <Select
          value={config.branchOn ?? BRANCH_NONE}
          onValueChange={(value) =>
            onChangeConfig({
              ...config,
              branchOn: value === BRANCH_NONE || value === null ? undefined : value,
            })
          }
        >
          <SelectTrigger
            id="vw-decide-branch-on"
            aria-invalid={invalidFields.has("branchOn") || undefined}
          >
            <SelectValue>{config.branchOn ?? intl.formatMessage(messages.branchNone)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={BRANCH_NONE}>{intl.formatMessage(messages.branchNone)}</SelectItem>
            {branchable.map((question) => (
              <SelectItem key={question.id} value={question.id}>
                {question.id}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.branchHelp} />
        </Text>
      </Box>
    </Box>
  );
}

function DecideQuestionCard({
  index,
  question,
  branches,
  canRemove,
  invalidFields,
  typeLabel,
  onChange,
  onRemove,
}: {
  index: number;
  question: VisualDecideQuestion;
  /** Whether this question picks the step's output, so its thresholds apply. */
  branches: boolean;
  canRemove: boolean;
  invalidFields: ReadonlySet<string>;
  typeLabel: Record<VisualDecideQuestionType, string>;
  onChange: (question: VisualDecideQuestion) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  const field = (name: string) => `questions.${index}.${name}`;

  return (
    <Box display="grid" spacing="1u" borderRadius="standard" border="standard" padding="1u">
      <div className="grid grid-cols-[1fr_8rem_auto] items-end gap-2">
        <Box display="grid" spacing="0.5u">
          <Label htmlFor={`vw-decide-question-${index}-id`} className="text-xs">
            <FormattedMessage {...messages.questionId} />
          </Label>
          <Input
            id={`vw-decide-question-${index}-id`}
            font="mono"
            value={question.id}
            aria-invalid={invalidFields.has(field("id")) || undefined}
            onChange={(event) => onChange({ ...question, id: toDecideId(event.target.value) })}
          />
        </Box>
        <Select
          value={question.type}
          onValueChange={(type) => {
            if (type !== "boolean" && type !== "choice" && type !== "score") return;
            if (type !== question.type) onChange(convertDecideQuestion(question, type));
          }}
        >
          <SelectTrigger aria-label={intl.formatMessage(messages.questionType)}>
            <SelectValue>{typeLabel[question.type]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="boolean">{typeLabel.boolean}</SelectItem>
            <SelectItem value="choice">{typeLabel.choice}</SelectItem>
            <SelectItem value="score">{typeLabel.score}</SelectItem>
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={intl.formatMessage(messages.removeQuestion, { index: index + 1 })}
          disabled={!canRemove}
          onClick={onRemove}
        >
          <TrashIcon className="size-4" />
        </Button>
      </div>
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...messages.questionIdHelp} values={{ id: question.id || "…" }} />
      </Text>
      <Box display="grid" spacing="0.5u">
        <Label htmlFor={`vw-decide-question-${index}-instructions`} className="text-xs">
          <FormattedMessage {...messages.questionInstructions} />
        </Label>
        <Textarea
          id={`vw-decide-question-${index}-instructions`}
          value={question.instructions}
          placeholder={intl.formatMessage(messages.questionInstructionsPlaceholder)}
          aria-invalid={invalidFields.has(field("instructions")) || undefined}
          onChange={(event) => onChange({ ...question, instructions: event.target.value })}
        />
      </Box>

      {question.type === "boolean" ? (
        <>
          <Box display="grid" spacing="0.5u">
            <Label htmlFor={`vw-decide-question-${index}-true`} className="text-xs">
              <FormattedMessage {...messages.trueCriteria} />
            </Label>
            <Textarea
              id={`vw-decide-question-${index}-true`}
              value={question.trueCriteria ?? ""}
              onChange={(event) => onChange({ ...question, trueCriteria: event.target.value })}
            />
          </Box>
          <Box display="grid" spacing="0.5u">
            <Label htmlFor={`vw-decide-question-${index}-false`} className="text-xs">
              <FormattedMessage {...messages.falseCriteria} />
            </Label>
            <Textarea
              id={`vw-decide-question-${index}-false`}
              value={question.falseCriteria ?? ""}
              onChange={(event) => onChange({ ...question, falseCriteria: event.target.value })}
            />
          </Box>
          {branches ? (
            <>
              <Grid columns={2} spacing="1u">
                <Box display="grid" spacing="0.5u">
                  <Label htmlFor={`vw-decide-question-${index}-yes`} className="text-xs">
                    <FormattedMessage {...messages.yesThreshold} />
                  </Label>
                  <Input
                    id={`vw-decide-question-${index}-yes`}
                    type="number"
                    min={0.5}
                    max={1}
                    step={0.05}
                    value={question.yesThreshold ?? ""}
                    onChange={(event) =>
                      onChange({
                        ...question,
                        yesThreshold: parseThreshold(event.target.value, 0.5),
                      })
                    }
                  />
                </Box>
                <Box display="grid" spacing="0.5u">
                  <Label htmlFor={`vw-decide-question-${index}-no`} className="text-xs">
                    <FormattedMessage {...messages.noThreshold} />
                  </Label>
                  <Input
                    id={`vw-decide-question-${index}-no`}
                    type="number"
                    min={0.5}
                    max={1}
                    step={0.05}
                    value={question.noThreshold ?? ""}
                    onChange={(event) =>
                      onChange({
                        ...question,
                        noThreshold: parseThreshold(event.target.value, 0.5),
                      })
                    }
                  />
                </Box>
              </Grid>
              <Text size="xsmall" tone="subtle">
                <FormattedMessage {...messages.booleanThresholdHelp} />
              </Text>
            </>
          ) : null}
        </>
      ) : null}

      {question.type === "choice" ? (
        <Box display="grid" spacing="1u">
          <Label className="text-xs">
            <FormattedMessage {...messages.optionsLabel} />
          </Label>
          {question.options.map((option, optionIndex) => (
            <div
              key={optionIndex}
              className={
                branches
                  ? "grid grid-cols-[8rem_1fr_5rem_auto] gap-2"
                  : "grid grid-cols-[8rem_1fr_auto] gap-2"
              }
            >
              <Input
                font="mono"
                aria-label={intl.formatMessage(messages.optionId, { index: optionIndex + 1 })}
                value={option.id}
                aria-invalid={invalidFields.has(field(`options.${optionIndex}.id`)) || undefined}
                onChange={(event) =>
                  onChange({
                    ...question,
                    options: question.options.map((entry, entryIndex) =>
                      entryIndex === optionIndex
                        ? { ...entry, id: toDecideId(event.target.value) }
                        : entry,
                    ),
                  })
                }
              />
              <Input
                aria-label={intl.formatMessage(messages.optionDescription, {
                  index: optionIndex + 1,
                })}
                value={option.description}
                onChange={(event) =>
                  onChange({
                    ...question,
                    options: question.options.map((entry, entryIndex) =>
                      entryIndex === optionIndex
                        ? { ...entry, description: event.target.value }
                        : entry,
                    ),
                  })
                }
              />
              {branches ? (
                <Input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  aria-label={intl.formatMessage(messages.optionThreshold, {
                    index: optionIndex + 1,
                  })}
                  value={option.threshold ?? ""}
                  onChange={(event) =>
                    onChange({
                      ...question,
                      options: question.options.map((entry, entryIndex) =>
                        entryIndex === optionIndex
                          ? { ...entry, threshold: parseThreshold(event.target.value, 0) }
                          : entry,
                      ),
                    })
                  }
                />
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={intl.formatMessage(messages.removeOption, { index: optionIndex + 1 })}
                disabled={question.options.length <= VISUAL_DECIDE_LIMITS.minOptions}
                onClick={() =>
                  onChange({
                    ...question,
                    options: question.options.filter((_, entryIndex) => entryIndex !== optionIndex),
                  })
                }
              >
                <TrashIcon className="size-4" />
              </Button>
            </div>
          ))}
          {branches ? (
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...messages.thresholdHelp} />
            </Text>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={question.options.length >= VISUAL_DECIDE_LIMITS.options}
            onClick={() =>
              onChange({
                ...question,
                options: [
                  ...question.options,
                  {
                    id: nextDecideId(
                      "option",
                      question.options.map((option) => option.id),
                    ),
                    description: "",
                  },
                ],
              })
            }
          >
            <PlusIcon className="size-4" />
            <FormattedMessage {...messages.addOption} />
          </Button>
        </Box>
      ) : null}

      {question.type === "score" ? (
        <Box display="grid" spacing="1u">
          <Label className="text-xs">
            <FormattedMessage {...messages.levelsLabel} />
          </Label>
          {question.levels.map((level, levelIndex) => (
            <div key={levelIndex} className="grid grid-cols-[2rem_1fr_auto] items-center gap-2">
              <Text tagName="span" alignment="center" font="mono" size="xsmall" tone="subtle">
                {levelIndex}
              </Text>
              <Input
                aria-label={intl.formatMessage(messages.levelDescription, { score: levelIndex })}
                value={level.description}
                onChange={(event) =>
                  onChange({
                    ...question,
                    levels: question.levels.map((entry, entryIndex) =>
                      entryIndex === levelIndex ? { description: event.target.value } : entry,
                    ),
                  })
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={intl.formatMessage(messages.removeLevel, { score: levelIndex })}
                disabled={question.levels.length <= VISUAL_DECIDE_LIMITS.minLevels}
                onClick={() =>
                  onChange({
                    ...question,
                    levels: question.levels.filter((_, entryIndex) => entryIndex !== levelIndex),
                  })
                }
              >
                <TrashIcon className="size-4" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={question.levels.length >= VISUAL_DECIDE_LIMITS.levels}
            onClick={() =>
              onChange({ ...question, levels: [...question.levels, { description: "" }] })
            }
          >
            <PlusIcon className="size-4" />
            <FormattedMessage {...messages.addLevel} />
          </Button>
        </Box>
      ) : null}
    </Box>
  );
}
