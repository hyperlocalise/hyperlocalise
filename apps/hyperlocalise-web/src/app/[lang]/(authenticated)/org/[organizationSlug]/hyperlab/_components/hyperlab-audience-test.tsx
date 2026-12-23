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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text, TypographyH4, TypographyP } from "@/components/ui/typography";
import type { ExperimentCriterionNode } from "@/lib/database/schema/experiments";

import {
  criterionAttributeNames,
  HYPERLAB_ATTRIBUTE_PRESETS,
  matchesCriterion,
  ruleGroupToCriterion,
  ruleProblem,
  sampleVisitor,
  summarizeCriterion,
  type HyperlabRuleGroup,
} from "./hyperlab-criterion";
import { hyperlabLibraryMessages as messages } from "./hyperlab-library.messages";

type TestResult = {
  /** The rules the result is for. Editing them makes it out of date. */
  key: string;
  outcome: "match" | "no_match" | "invalid";
  passed: string[];
  failed: string[];
};

function topLevelRules(criterion: ExperimentCriterionNode | null): ExperimentCriterionNode[] {
  if (!criterion) {
    return [];
  }
  return criterion.type === "and" || criterion.type === "or" ? criterion.children : [criterion];
}

/** Runs the rules on screen, saved or not, against a sample visitor. Nothing is sent. */
export function HyperlabAudienceTest({ group }: { group: HyperlabRuleGroup }) {
  const intl = useIntl();
  const [values, setValues] = useState<Record<string, string>>({});
  const [result, setResult] = useState<TestResult | null>(null);
  const criterion = ruleGroupToCriterion(group);
  const names = criterionAttributeNames(criterion);
  const key = JSON.stringify([group, names.map((name) => values[name] ?? "")]);

  function runTest() {
    if (group.rules.some((rule) => ruleProblem(rule) !== null)) {
      setResult({ key, outcome: "invalid", passed: [], failed: [] });
      return;
    }
    const visitor = sampleVisitor(criterion, values);
    const rules = topLevelRules(criterion);
    setResult({
      key,
      outcome: matchesCriterion(criterion, visitor) ? "match" : "no_match",
      passed: rules.filter((rule) => matchesCriterion(rule, visitor)).map(summarizeCriterion),
      failed: rules.filter((rule) => !matchesCriterion(rule, visitor)).map(summarizeCriterion),
    });
  }

  const shown = result?.key === key ? result : null;
  return (
    <Rows tagName="section" spacing="1.5u">
      <Rows spacing="0.5u">
        <TypographyH4 tagName="h2" className="pb-0">
          <FormattedMessage {...messages.testTitle} />
        </TypographyH4>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.testDescription} />
        </TypographyP>
      </Rows>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          runTest();
        }}
      >
        {names.map((name) => (
          <Field key={name} width="sm">
            <FieldLabel htmlFor={`hyperlab-sample-${name}`} breakBehavior="all">
              {HYPERLAB_ATTRIBUTE_PRESETS.find((preset) => preset.name === name)?.label ?? name}
            </FieldLabel>
            <Input
              id={`hyperlab-sample-${name}`}
              value={values[name] ?? ""}
              autoComplete="off"
              onChange={(event) =>
                setValues((current) => ({ ...current, [name]: event.target.value }))
              }
            />
          </Field>
        ))}
        <Button type="submit" variant="outline">
          <FormattedMessage {...messages.testRun} />
        </Button>
      </form>
      <Box role="status">
        {shown ? (
          <Alert
            announce="static"
            intent={
              shown.outcome === "match"
                ? "success"
                : shown.outcome === "invalid"
                  ? "warning"
                  : "neutral"
            }
          >
            <AlertTitle>
              <FormattedMessage
                {...(shown.outcome === "match"
                  ? messages.testMatch
                  : shown.outcome === "invalid"
                    ? messages.testInvalid
                    : messages.testNoMatch)}
              />
            </AlertTitle>
            {shown.outcome === "invalid" ? null : (
              <AlertDescription className="flex flex-col gap-1">
                {shown.passed.length + shown.failed.length === 0 ? (
                  <FormattedMessage {...messages.testNoRules} />
                ) : null}
                {shown.passed.length > 0 ? (
                  <Text tagName="span" size="inherit">
                    <FormattedMessage
                      {...messages.testPassed}
                      values={{ rules: intl.formatList(shown.passed, { type: "unit" }) }}
                    />
                  </Text>
                ) : null}
                {shown.failed.length > 0 ? (
                  <Text tagName="span" size="inherit">
                    <FormattedMessage
                      {...messages.testFailed}
                      values={{ rules: intl.formatList(shown.failed, { type: "unit" }) }}
                    />
                  </Text>
                ) : null}
              </AlertDescription>
            )}
          </Alert>
        ) : null}
      </Box>
      <TypographyP size="xsmall" tone="subtle">
        <FormattedMessage {...messages.testNote} />
      </TypographyP>
    </Rows>
  );
}
