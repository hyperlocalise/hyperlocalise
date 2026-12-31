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
import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TypographyP } from "@/components/ui/typography";
import { EditOnly } from "@/components/ui/view-only-fields";
import type {
  ExperimentCriterionAttributeNode,
  ExperimentCriterionMatch,
} from "./audience-criterion";

import { criterionBuilderMessages as messages } from "./criterion-builder.messages";
import {
  attributeValueToInput,
  emptyAttributeRule,
  HYPERLAB_ATTRIBUTE_PRESETS,
  HYPERLAB_MATCH_OPTIONS,
  ruleProblem,
  summarizeCriterion,
  type HyperlabRuleGroup,
} from "./audience-criterion";

const CUSTOM_ATTRIBUTE = "__custom";

/** Editing a rule saved with a number keeps it a number: "5" does not match a visitor's 5. */
function keepNumber(previous: ExperimentCriterionAttributeNode["value"], text: string) {
  return typeof previous === "number" && String(Number(text)) === text ? Number(text) : text;
}

export function HyperlabCriterionBuilder({
  group,
  onChange,
  showProblems = false,
}: {
  group: HyperlabRuleGroup;
  onChange: (next: HyperlabRuleGroup) => void;
  /** Marks rules that cannot be saved. Off until the first try, so a new rule is not an error. */
  showProblems?: boolean;
}) {
  const intl = useIntl();
  const combinerItems = [
    { value: "and", label: intl.formatMessage(messages.matchAll) },
    { value: "or", label: intl.formatMessage(messages.matchAny) },
  ];

  const attributeLabel = intl.formatMessage(messages.ruleAttributeLabel);
  const matchLabel = intl.formatMessage(messages.ruleMatchLabel);
  const valueLabel = intl.formatMessage(messages.ruleValueLabel);
  const presetNames: string[] = HYPERLAB_ATTRIBUTE_PRESETS.map((item) => item.name);
  const attributeItems = [
    ...HYPERLAB_ATTRIBUTE_PRESETS.map((item) => ({ value: item.name, label: item.label })),
    { value: CUSTOM_ATTRIBUTE, label: intl.formatMessage(messages.customAttribute) },
  ];

  function changeRule(index: number, change: Partial<ExperimentCriterionAttributeNode>) {
    const rules = group.rules.slice();
    rules[index] = { ...group.rules[index]!, ...change };
    onChange({ ...group, rules });
  }

  return (
    <Rows spacing="2u">
      {group.rules.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.noRules} />
        </TypographyP>
      ) : (
        <Rows spacing="1u">
          <RuleSelect
            label={intl.formatMessage(messages.matchModeLabel)}
            width="sm"
            value={group.type}
            items={combinerItems}
            onChange={(next) => {
              if (next === "and" || next === "or") {
                onChange({ ...group, type: next });
              }
            }}
          />
          {group.rules.map((rule, index) => {
            const isCustom = !presetNames.includes(rule.name);
            const problem = showProblems ? ruleProblem(rule) : null;
            const isValueWrong = problem === "value" || problem === "number";
            const matchOption = HYPERLAB_MATCH_OPTIONS.find((item) => item.value === rule.match);
            return (
              // Reads as a sentence: "Country is JP".
              <Row key={index} spacing="1u" alignY="start">
                <Grid columns={{ base: 1, small: 3 }} spacing="1u" alignY="start">
                  <Rows spacing="1u">
                    <RuleSelect
                      label={attributeLabel}
                      value={isCustom ? CUSTOM_ATTRIBUTE : rule.name}
                      items={attributeItems}
                      onChange={(next) =>
                        changeRule(index, { name: next === CUSTOM_ATTRIBUTE ? "" : next })
                      }
                    />
                    {isCustom ? (
                      <Field density="compact">
                        <Input
                          aria-label={attributeLabel}
                          placeholder={attributeLabel}
                          value={rule.name}
                          aria-invalid={problem === "name"}
                          onChange={(event) => changeRule(index, { name: event.target.value })}
                        />
                        {problem === "name" ? (
                          <FieldError>
                            <FormattedMessage {...messages.ruleNameProblem} />
                          </FieldError>
                        ) : null}
                      </Field>
                    ) : null}
                  </Rows>
                  <RuleSelect
                    label={matchLabel}
                    value={rule.match}
                    items={HYPERLAB_MATCH_OPTIONS}
                    onChange={(next) =>
                      changeRule(index, { match: next as ExperimentCriterionMatch })
                    }
                  />
                  {matchOption?.needsValue ? (
                    <Field density="compact">
                      <Input
                        aria-label={valueLabel}
                        placeholder={valueLabel}
                        aria-invalid={isValueWrong}
                        value={attributeValueToInput(rule)}
                        onChange={(event) =>
                          changeRule(index, { value: keepNumber(rule.value, event.target.value) })
                        }
                      />
                      {isValueWrong ? (
                        <FieldError>
                          <FormattedMessage
                            {...(problem === "number"
                              ? messages.ruleNumberProblem
                              : messages.ruleValueProblem)}
                          />
                        </FieldError>
                      ) : null}
                      {matchOption.multi ? (
                        <FieldDescription>
                          <FormattedMessage {...messages.ruleValueHint} />
                        </FieldDescription>
                      ) : null}
                    </Field>
                  ) : null}
                </Grid>
                <EditOnly>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={intl.formatMessage(messages.removeRule)}
                    onClick={() =>
                      onChange({
                        ...group,
                        rules: group.rules.filter((_, ruleIndex) => ruleIndex !== index),
                      })
                    }
                  >
                    <XIcon />
                  </Button>
                </EditOnly>
              </Row>
            );
          })}
        </Rows>
      )}
      {group.nested.length > 0 ? (
        <Rows spacing="1u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.nestedRulesHint} />
          </TypographyP>
          <TypographyP size="small">
            {summarizeCriterion({ type: group.type, children: group.nested })}
          </TypographyP>
        </Rows>
      ) : null}
      <EditOnly>
        <Button
          type="button"
          variant="outline"
          size="sm"
          width="content"
          onClick={() => onChange({ ...group, rules: [...group.rules, emptyAttributeRule()] })}
        >
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.addRule} />
        </Button>
      </EditOnly>
    </Rows>
  );
}

function RuleSelect({
  label,
  value,
  items,
  width = "full",
  onChange,
}: {
  /** Names it for screen readers. The value says enough for others. */
  label: string;
  value: string;
  items: readonly { value: string; label: string }[];
  width?: "full" | "sm";
  onChange: (value: string) => void;
}) {
  return (
    <Select
      value={value}
      items={items.map(({ value: itemValue, label: itemLabel }) => ({
        value: itemValue,
        label: itemLabel,
      }))}
      onValueChange={(next) => {
        if (next) {
          onChange(next);
        }
      }}
    >
      <SelectTrigger aria-label={label} width={width}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} label={item.label}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
