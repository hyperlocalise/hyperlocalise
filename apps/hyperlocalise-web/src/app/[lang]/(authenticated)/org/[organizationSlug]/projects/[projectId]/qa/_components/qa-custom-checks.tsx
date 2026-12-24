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
import { observer } from "mobx-react-lite";
import { useId } from "react";
import { useIntl, type IntlShape } from "react-intl";
import { PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Text } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { qaCustomCheckError, type QaCustomCheckError } from "@/lib/qa/custom-check-error";
import {
  MAX_QA_CUSTOM_CHECK_MESSAGE_LENGTH,
  MAX_QA_CUSTOM_CHECK_NAME_LENGTH,
  MAX_QA_CUSTOM_CHECK_PATTERN_LENGTH,
  MAX_QA_CUSTOM_CHECKS,
  normalizeQaLocale,
  type QaCheckPolicy,
  type QaCustomCheck,
} from "@/lib/qa/qa-policy";

import type { QaProjectUiStore } from "../store/qa-project-ui-store";
import { qaCustomChecksMessages as messages } from "./qa-custom-checks.messages";

function patternError(error: QaCustomCheckError, intl: IntlShape) {
  return intl.formatMessage(
    error === "pattern_matches_empty" ? messages.errorMatchesEmpty : messages.errorExpression,
  );
}

/** The project's own rules under the "Custom checks" setting, with a form to add or edit one. */
export const QaCustomChecks = observer(function QaCustomChecks({
  policy,
  targetLocales,
  disabled,
  store,
}: {
  policy: QaCheckPolicy;
  targetLocales: readonly string[];
  disabled: boolean;
  store: QaProjectUiStore;
}) {
  const intl = useIntl();
  const rules = policy.custom_check.rules ?? [];
  const draft = store.customCheckDraft;
  const isNew = draft !== null && !rules.some((rule) => rule.id === draft.id);

  return (
    <Rows spacing="1u">
      {rules.map((rule) =>
        draft?.id === rule.id ? (
          <QaCustomCheckForm
            key={rule.id}
            draft={draft}
            isNew={false}
            policy={policy}
            targetLocales={targetLocales}
            disabled={disabled}
            store={store}
          />
        ) : (
          <Box key={rule.id} background="faint" borderRadius="medium" padding="1u">
            <Row spacing="1u" alignX="spaceBetween" alignY="center">
              <Rows spacing="0.25u" minWidth="0">
                <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                  <Text size="small" weight="medium">
                    {rule.name}
                  </Text>
                  {rule.regex ? (
                    <Badge variant="outline">{intl.formatMessage(messages.expression)}</Badge>
                  ) : null}
                  {rule.locales?.map((locale) => (
                    <Badge key={locale} variant="outline">
                      {formatLocaleDisplayName(intl, locale)}
                    </Badge>
                  ))}
                </Row>
                <Text size="xsmall" tone="subtle" lineClamp={2}>
                  {intl.formatMessage(
                    rule.kind === "forbidden"
                      ? messages.summaryForbidden
                      : messages.summaryRequired,
                    { text: rule.pattern },
                  )}
                  {rule.sourcePattern
                    ? ` ${intl.formatMessage(messages.summarySource, { text: rule.sourcePattern })}`
                    : null}
                </Text>
              </Rows>
              <Row spacing="0.5u" width="auto">
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={disabled || draft !== null}
                  aria-label={intl.formatMessage(messages.edit, { name: rule.name })}
                  onClick={() => store.editCustomCheck(rule)}
                >
                  <PencilSimpleIcon />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={disabled || draft !== null}
                  aria-label={intl.formatMessage(messages.remove, { name: rule.name })}
                  onClick={() => store.removeCustomCheck(policy, rule.id)}
                >
                  <TrashIcon />
                </Button>
              </Row>
            </Row>
          </Box>
        ),
      )}
      {draft && isNew ? (
        <QaCustomCheckForm
          draft={draft}
          isNew
          policy={policy}
          targetLocales={targetLocales}
          disabled={disabled}
          store={store}
        />
      ) : null}
      {draft ? null : (
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || rules.length >= MAX_QA_CUSTOM_CHECKS}
            onClick={() => store.addCustomCheck()}
          >
            <PlusIcon data-icon="inline-start" />
            {intl.formatMessage(messages.add)}
          </Button>
          {rules.length >= MAX_QA_CUSTOM_CHECKS ? (
            <Text size="xsmall" tone="subtle">
              {intl.formatMessage(messages.limit, { max: MAX_QA_CUSTOM_CHECKS })}
            </Text>
          ) : null}
        </Row>
      )}
    </Rows>
  );
});

const QaCustomCheckForm = observer(function QaCustomCheckForm({
  draft,
  isNew,
  policy,
  targetLocales,
  disabled,
  store,
}: {
  draft: QaCustomCheck;
  isNew: boolean;
  policy: QaCheckPolicy;
  targetLocales: readonly string[];
  disabled: boolean;
  store: QaProjectUiStore;
}) {
  const intl = useIntl();
  const id = useId();
  const error = draft.pattern ? qaCustomCheckError(draft) : null;
  const complete = draft.name.trim() !== "" && draft.pattern !== "" && error === null;
  const chosen = draft.locales ?? [];
  // A rule can name a language that the project has dropped since.
  const locales = [...new Set([...targetLocales.map(normalizeQaLocale), ...chosen])];

  return (
    <Box
      role="group"
      aria-label={intl.formatMessage(isNew ? messages.formAdd : messages.formEdit)}
      display="flex"
      flexDirection="column"
      spacing="2u"
      border="standard"
      borderRadius="medium"
      padding="1.5u"
    >
      <Field density="compact">
        <FieldLabel>{intl.formatMessage(messages.name)}</FieldLabel>
        <Input
          autoFocus
          value={draft.name}
          maxLength={MAX_QA_CUSTOM_CHECK_NAME_LENGTH}
          placeholder={intl.formatMessage(messages.namePlaceholder)}
          onChange={(event) => store.updateCustomCheck({ name: event.target.value })}
        />
      </Field>
      <Rows spacing="1u">
        <SegmentedControl
          size="compact"
          aria-label={intl.formatMessage(messages.kind)}
          value={draft.kind}
          onValueChange={(kind: QaCustomCheck["kind"]) => store.updateCustomCheck({ kind })}
        >
          <SegmentedControlItem value="forbidden">
            {intl.formatMessage(messages.kindForbidden)}
          </SegmentedControlItem>
          <SegmentedControlItem value="required">
            {intl.formatMessage(messages.kindRequired)}
          </SegmentedControlItem>
        </SegmentedControl>
        <Field density="compact">
          <FieldLabel>
            {intl.formatMessage(draft.regex ? messages.patternExpression : messages.patternText)}
          </FieldLabel>
          <Input
            value={draft.pattern}
            maxLength={MAX_QA_CUSTOM_CHECK_PATTERN_LENGTH}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(event) => store.updateCustomCheck({ pattern: event.target.value })}
          />
          {error && error !== "source_invalid" ? (
            <FieldError>{patternError(error, intl)}</FieldError>
          ) : null}
        </Field>
        <Row spacing="2u" wrap="wrap" constrainChildren={false} textSize="xsmall">
          <label htmlFor={`${id}-regex`} className="flex items-center gap-2">
            <Checkbox
              id={`${id}-regex`}
              checked={draft.regex === true}
              onCheckedChange={(checked) =>
                store.updateCustomCheck({ regex: checked === true || undefined })
              }
            />
            {intl.formatMessage(messages.expression)}
          </label>
          <label htmlFor={`${id}-case`} className="flex items-center gap-2">
            <Checkbox
              id={`${id}-case`}
              checked={draft.matchCase === true}
              onCheckedChange={(checked) =>
                store.updateCustomCheck({ matchCase: checked === true || undefined })
              }
            />
            {intl.formatMessage(messages.matchCase)}
          </label>
        </Row>
      </Rows>
      <Field density="compact">
        <FieldLabel>{intl.formatMessage(messages.source)}</FieldLabel>
        <Input
          value={draft.sourcePattern ?? ""}
          maxLength={MAX_QA_CUSTOM_CHECK_PATTERN_LENGTH}
          spellCheck={false}
          onChange={(event) =>
            store.updateCustomCheck({ sourcePattern: event.target.value || undefined })
          }
        />
        <FieldDescription>{intl.formatMessage(messages.sourceHelp)}</FieldDescription>
        {error === "source_invalid" ? <FieldError>{patternError(error, intl)}</FieldError> : null}
      </Field>
      {locales.length > 0 ? (
        <Rows spacing="1u">
          <Text id={`${id}-languages`} size="small" weight="medium">
            {intl.formatMessage(messages.languages)}
          </Text>
          <ScrollArea overscroll="contain" maxHeight="medium">
            <Row
              role="group"
              aria-labelledby={`${id}-languages`}
              aria-describedby={`${id}-languages-help`}
              spacing="2u"
              spacingY="1u"
              wrap="wrap"
              constrainChildren={false}
              textSize="xsmall"
            >
              {locales.map((locale) => (
                <label key={locale} htmlFor={`${id}-${locale}`} className="flex items-center gap-2">
                  <Checkbox
                    id={`${id}-${locale}`}
                    checked={chosen.includes(locale)}
                    onCheckedChange={(checked) => {
                      const next =
                        checked === true
                          ? [...chosen, locale]
                          : chosen.filter((entry) => entry !== locale);
                      store.updateCustomCheck({ locales: next.length > 0 ? next : undefined });
                    }}
                  />
                  {formatLocaleDisplayName(intl, locale)}
                </label>
              ))}
            </Row>
          </ScrollArea>
          <Text id={`${id}-languages-help`} size="xsmall" tone="subtle">
            {intl.formatMessage(messages.languagesHelp)}
          </Text>
        </Rows>
      ) : null}
      <Field density="compact">
        <FieldLabel>{intl.formatMessage(messages.message)}</FieldLabel>
        <Input
          value={draft.message ?? ""}
          maxLength={MAX_QA_CUSTOM_CHECK_MESSAGE_LENGTH}
          placeholder={intl.formatMessage(messages.messagePlaceholder)}
          onChange={(event) =>
            store.updateCustomCheck({ message: event.target.value || undefined })
          }
        />
      </Field>
      <Row spacing="1u" alignX="end">
        <Button type="button" size="sm" variant="ghost" onClick={() => store.cancelCustomCheck()}>
          {intl.formatMessage(messages.cancel)}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={disabled || !complete}
          onClick={() => store.applyCustomCheck(policy)}
        >
          {intl.formatMessage(isNew ? messages.applyAdd : messages.applyEdit)}
        </Button>
      </Row>
    </Box>
  );
});
