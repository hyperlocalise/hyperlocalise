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
import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { useIntl, type IntlShape } from "react-intl";
import {
  CheckCircleIcon,
  PencilSimpleIcon,
  PlusIcon,
  ProhibitIcon,
  TrashIcon,
} from "@phosphor-icons/react";

import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OptionCheckbox, OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { useViewOnly } from "@/components/ui/view-only-fields";
import { qaCustomCheckError, type QaCustomCheckError } from "./custom-check-error";
import {
  MAX_QA_CUSTOM_CHECK_MESSAGE_LENGTH,
  MAX_QA_CUSTOM_CHECK_NAME_LENGTH,
  MAX_QA_CUSTOM_CHECK_PATTERN_LENGTH,
  MAX_QA_CUSTOM_CHECKS,
  normalizeQaLocale,
  type QaCheckPolicy,
  type QaCustomCheck,
} from "../qa-policy";

import type { QaSettingsStore } from "../qa-settings-store";
import { qaCustomChecksMessages as messages } from "./qa-custom-checks.messages";

const KIND_ICONS: Record<QaCustomCheck["kind"], ReactNode> = {
  forbidden: <ProhibitIcon aria-hidden className="size-4 text-destructive" />,
  required: <CheckCircleIcon aria-hidden className="size-4 text-success" />,
};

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
  store: QaSettingsStore;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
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
                  {KIND_ICONS[rule.kind]}
                  <Text size="small" weight="medium">
                    {rule.name}
                  </Text>
                  {rule.regex ? (
                    <Badge variant="outline">{intl.formatMessage(messages.expression)}</Badge>
                  ) : null}
                  {rule.locales?.map((locale) => (
                    <Badge key={locale} variant="outline">
                      <Language locale={locale} show="name" />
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
              {viewOnly ? null : (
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
              )}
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
      {draft || viewOnly ? null : (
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
  store: QaSettingsStore;
}) {
  const intl = useIntl();
  const error = draft.pattern ? qaCustomCheckError(draft) : null;
  const complete = draft.name.trim() !== "" && draft.pattern !== "" && error === null;
  const chosen = draft.locales ?? [];
  // A rule can name a language that the project has dropped since.
  const locales = [...new Set([...targetLocales.map(normalizeQaLocale), ...chosen])];

  const patternLabel = intl.formatMessage(
    draft.regex ? messages.patternExpression : messages.patternText,
  );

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
      <Box>
        <OptionRow label={intl.formatMessage(messages.name)}>
          <OptionInput
            autoFocus
            width="full"
            label={intl.formatMessage(messages.name)}
            value={draft.name}
            maxLength={MAX_QA_CUSTOM_CHECK_NAME_LENGTH}
            placeholder={intl.formatMessage(messages.namePlaceholder)}
            onValueChange={(name) => store.updateCustomCheck({ name })}
          />
        </OptionRow>
        <OptionRow label={intl.formatMessage(messages.kind)}>
          <OptionSelect<QaCustomCheck["kind"]>
            label={intl.formatMessage(messages.kind)}
            value={draft.kind}
            options={(["forbidden", "required"] as const).map((kind) => ({
              value: kind,
              label: intl.formatMessage(
                kind === "forbidden" ? messages.kindForbidden : messages.kindRequired,
              ),
              icon: KIND_ICONS[kind],
            }))}
            onValueChange={(kind) => store.updateCustomCheck({ kind })}
          />
        </OptionRow>
        <OptionRow
          label={patternLabel}
          error={error && error !== "source_invalid" ? patternError(error, intl) : null}
        >
          <OptionInput
            width="full"
            label={patternLabel}
            value={draft.pattern}
            maxLength={MAX_QA_CUSTOM_CHECK_PATTERN_LENGTH}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            invalid={error !== null && error !== "source_invalid"}
            onValueChange={(pattern) => store.updateCustomCheck({ pattern })}
          />
          <OptionCheckbox
            checked={draft.regex === true}
            onCheckedChange={(checked) => store.updateCustomCheck({ regex: checked || undefined })}
          >
            {intl.formatMessage(messages.expression)}
          </OptionCheckbox>
          <OptionCheckbox
            checked={draft.matchCase === true}
            onCheckedChange={(checked) =>
              store.updateCustomCheck({ matchCase: checked || undefined })
            }
          >
            {intl.formatMessage(messages.matchCase)}
          </OptionCheckbox>
        </OptionRow>
        <OptionRow
          label={intl.formatMessage(messages.source)}
          help={intl.formatMessage(messages.sourceHelp)}
          error={error === "source_invalid" ? patternError(error, intl) : null}
        >
          <OptionInput
            width="full"
            label={intl.formatMessage(messages.source)}
            value={draft.sourcePattern ?? ""}
            maxLength={MAX_QA_CUSTOM_CHECK_PATTERN_LENGTH}
            spellCheck={false}
            invalid={error === "source_invalid"}
            onValueChange={(text) => store.updateCustomCheck({ sourcePattern: text || undefined })}
          />
        </OptionRow>
        {locales.length > 0 ? (
          <OptionRow label={intl.formatMessage(messages.languages)}>
            <LocalesMenu
              showCaret
              name={intl.formatMessage(messages.languages)}
              placeholder={intl.formatMessage(messages.allLanguages)}
              value={chosen}
              sourceLocale=""
              locales={locales}
              onValueChange={(next) =>
                store.updateCustomCheck({ locales: next.length > 0 ? next : undefined })
              }
            />
          </OptionRow>
        ) : null}
        <OptionRow label={intl.formatMessage(messages.message)}>
          <OptionInput
            width="full"
            label={intl.formatMessage(messages.message)}
            value={draft.message ?? ""}
            maxLength={MAX_QA_CUSTOM_CHECK_MESSAGE_LENGTH}
            placeholder={intl.formatMessage(messages.messagePlaceholder)}
            onValueChange={(text) => store.updateCustomCheck({ message: text || undefined })}
          />
        </OptionRow>
      </Box>
      <Row spacing="1u" alignX="end">
        <Button type="button" size="sm" variant="ghost" onClick={() => store.cancelCustomCheck()}>
          {intl.formatMessage(messages.cancel)}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || !complete}
          onClick={() => store.applyCustomCheck(policy)}
        >
          {intl.formatMessage(isNew ? messages.applyAdd : messages.applyEdit)}
        </Button>
      </Row>
    </Box>
  );
});
