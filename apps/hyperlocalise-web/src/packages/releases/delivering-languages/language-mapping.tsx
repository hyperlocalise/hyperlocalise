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
"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowCounterClockwiseIcon,
  FloppyDiskIcon,
  InfoIcon,
  PlusIcon,
  TranslateIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { BackIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Language, LanguageFlag } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { OptionInput, OptionRow } from "@/components/ui/option-row";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { getLocaleLabel } from "@/lib/i18n/locales";
import {
  checkOtaLocaleAlias,
  normalizeOtaLocale,
  resolveOtaLocale,
} from "@/lib/ota/locale-delivery";
import { DistributionRefusal } from "@/packages/releases/changing-distributions/distribution-change";

import { distributionDeliveryMessages as messages } from "./distribution-delivery.messages";
import type { LanguageDelivery, LocaleRules, MappingRule } from "./language-delivery";

type Mapping = LanguageDelivery["mappings"][number];
const mappingAlias = (mapping: Mapping) => mapping.alias;
type Rule = Pick<Mapping, "alias" | "target">;
/** A rule can't come back once its language has left the distribution. */
function canRestore(delivery: LanguageDelivery, target: string) {
  return delivery.locales.some(
    ({ locale, isInNextRelease }) => locale === target && isInNextRelease,
  );
}

/** Rules that decide which language an app gets for a locale. They apply on the next release. */
export function LanguageMapping({
  delivery,
  canEdit,
  onBack,
  onOpenSettings,
  onReview,
  onSaveRule,
  onRemoveRule,
}: {
  delivery: LanguageDelivery;
  canEdit: boolean;
  onBack: () => void;
  onOpenSettings: () => void;
  onReview: () => void;
  /** Resolves with the rules as they are now. Rejects with the reason. */
  onSaveRule: (rule: MappingRule) => Promise<LanguageDelivery>;
  onRemoveRule: (alias: string) => Promise<LanguageDelivery>;
}) {
  const intl = useIntl();
  const [editing, setEditing] = useState<MappingRule | null>(null);
  const done = useDoneMark();
  const mappingRows = useRemovedRow(delivery.mappings, mappingAlias);

  const failure = useFailureNotice();
  const remove = useAction({
    onStart: failure.clear,
    run: ({ alias }: Mapping) => onRemoveRule(alias),
    onDone: (saved, mapping) =>
      mappingRows.remove(mapping, intl.formatMessage(doneMarkMessages.removed), {
        canUndo: canRestore(saved, mapping.target),
      }),
    onFail: (_mapping, error) => failure.show(intl.formatMessage(messages.removeFailed), error),
  });
  const restore = useAction({
    onStart: failure.clear,
    run: ({ alias, target }: Rule) => onSaveRule({ alias, target }),
    onDone: (_saved, { alias }) => {
      if (mappingRows.markAt(alias)) mappingRows.clear();
      done.show(intl.formatMessage(doneMarkMessages.restored), alias);
    },
    onFail: (_rule, error) => failure.show(intl.formatMessage(messages.restoreFailed), error),
  });

  const pendingCount =
    delivery.mappings.filter((mapping) => mapping.status === "pending").length +
    delivery.removedMappings.length;
  // A rule that was live moves to this list once its own row is gone.
  const removedMappings = delivery.removedMappings.filter(
    ({ alias }) => !mappingRows.markAt(alias),
  );
  const isEmpty =
    mappingRows.rows.length + delivery.removedMappings.length + delivery.exportCodes.length === 0;

  /** A removed rule. Undo stays until the next release, also after people come back. */
  function removedRow({ alias, target }: Rule, mark?: ReactNode) {
    const isStillLive = delivery.removedMappings.some((mapping) => mapping.alias === alias);
    const { locale } = resolveOtaLocale(
      { languages: delivery.next.languages, language_mapping: delivery.next.languageMapping },
      alias,
    );
    return (
      <MappingRow
        key={`removed:${alias}`}
        mark={mark}
        alias={alias}
        target={target}
        isTargetOff={false}
        note={
          !isStillLive ? null : locale ? (
            <FormattedMessage
              {...messages.removedNext}
              values={{ language: getLocaleLabel(locale) }}
            />
          ) : (
            <FormattedMessage {...messages.removedNextBundled} />
          )
        }
        status={
          isStillLive ? (
            <Badge intent="warning" appearance="muted">
              <FormattedMessage {...messages.statusRemoved} />
            </Badge>
          ) : null
        }
        actions={
          !canEdit ? null : canRestore(delivery, target) ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              // It takes the place of the Remove button that was just pressed.
              autoFocus={Boolean(mark)}
              pending={restore.input?.alias === alias}
              disabled={restore.isPending}
              aria-label={intl.formatMessage(messages.undoRemoveLabel, { alias })}
              onClick={() => restore.start({ alias, target })}
            >
              <ArrowCounterClockwiseIcon />
              <FormattedMessage {...doneMarkMessages.undo} />
            </Button>
          ) : (
            <></>
          )
        }
      />
    );
  }

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="3u"
      aria-label={intl.formatMessage(messages.openMapping)}
    >
      <Box display="grid" spacing="1u">
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          <Row spacing="0.5u" alignY="center" width="auto">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={intl.formatMessage(messages.back)}
              onClick={onBack}
            >
              <BackIcon />
            </Button>
            <Title tagName="h3" typographyRole="group-title">
              <FormattedMessage {...messages.openMapping} />
            </Title>
          </Row>
          {canEdit ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setEditing({ alias: "", target: "" })}
            >
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.addMapping} />
            </Button>
          ) : null}
        </Row>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.mappingHelp} />
        </TypographyP>
      </Box>

      {pendingCount > 0 ? (
        <Alert announce="static" intent="info">
          <InfoIcon />
          <AlertTitle>
            <FormattedMessage {...messages.pendingTitle} values={{ count: pendingCount }} />
          </AlertTitle>
          <AlertDescription layout="row">
            <FormattedMessage {...messages.pendingDescription} />
            {canEdit ? (
              <Button type="button" size="sm" variant="outline" tone="content" onClick={onReview}>
                <FormattedMessage {...messages.review} />
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {isEmpty ? (
        <Empty frame="outline">
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage {...messages.noMappings} />
            </EmptyTitle>
            <EmptyDescription>
              <FormattedMessage {...messages.noMappingsHelp} />
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Table minWidth="medium" stackBelow="small" frame="outline">
          <TableHeader background="muted">
            <TableRow>
              <TableHead>
                <FormattedMessage {...messages.columnRequests} />
              </TableHead>
              <TableHead>
                <FormattedMessage {...messages.columnTarget} />
              </TableHead>
              <TableHead>
                <FormattedMessage {...messages.columnStatus} />
              </TableHead>
              {canEdit ? (
                <TableHead hideLabel>
                  <FormattedMessage {...messages.columnActions} />
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {mappingRows.rows.map((mapping) =>
              mappingRows.markAt(mapping.alias) ? (
                removedRow(mapping, mappingRows.markAt(mapping.alias))
              ) : (
                <MappingRow
                  key={`rule:${mapping.alias}`}
                  mark={done.markAt(mapping.alias)}
                  flash={Boolean(done.labelAt(mapping.alias))}
                  alias={mapping.alias}
                  target={mapping.target}
                  isTargetOff={!mapping.isTargetEnabled && mapping.status !== "unmatched"}
                  note={
                    mapping.overridesExportCode ? (
                      <FormattedMessage
                        {...messages.overrides}
                        values={mapping.overridesExportCode}
                      />
                    ) : null
                  }
                  status={
                    mapping.status === "live" ? (
                      <StatusBadge status="done">
                        <FormattedMessage {...messages.statusLive} />
                      </StatusBadge>
                    ) : mapping.status === "pending" ? (
                      <StatusBadge status="queued">
                        <FormattedMessage {...messages.nextRelease} />
                      </StatusBadge>
                    ) : (
                      <StatusBadge status="failed">
                        <FormattedMessage {...messages.statusUnmatched} />
                      </StatusBadge>
                    )
                  }
                  actions={
                    !canEdit ? null : (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={intl.formatMessage(messages.editLabel, {
                            alias: mapping.alias,
                          })}
                          onClick={() =>
                            setEditing({
                              alias: mapping.alias,
                              target: mapping.target,
                              replaces: mapping.alias,
                            })
                          }
                        >
                          <FormattedMessage {...messages.edit} />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={intl.formatMessage(messages.removeLabel, {
                            alias: mapping.alias,
                          })}
                          disabled={remove.isPending}
                          onClick={() => remove.start(mapping)}
                        >
                          <FormattedMessage {...messages.remove} />
                        </Button>
                      </>
                    )
                  }
                />
              ),
            )}
            {delivery.exportCodes.map(({ code, locale }) => (
              <MappingRow
                key={`project:${code}`}
                alias={code}
                target={locale}
                isTargetOff={!delivery.next.languages.includes(locale)}
                status={
                  <Badge intent="neutral" appearance="muted">
                    <FormattedMessage {...messages.statusProject} />
                  </Badge>
                }
                actions={
                  canEdit ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={intl.formatMessage(messages.overrideLabel, { alias: code })}
                      onClick={() => setEditing({ alias: code, target: "" })}
                    >
                      <FormattedMessage {...messages.override} />
                    </Button>
                  ) : null
                }
              />
            ))}
            {removedMappings.map((mapping) => removedRow(mapping))}
          </TableBody>
        </Table>
      )}

      {failure.notice}

      <LocaleTester delivery={delivery} />

      {editing ? (
        <MappingDialog
          // A duplicate switches the dialog to the rule it matches.
          key={editing.replaces ?? `new:${editing.alias}`}
          delivery={delivery}
          initial={editing}
          onEditExisting={setEditing}
          onOpenSettings={() => {
            setEditing(null);
            onOpenSettings();
          }}
          onClose={() => setEditing(null)}
          onSave={async (rule) => {
            await onSaveRule(rule);
            setEditing(null);
            const isNew = editing.replaces === undefined;
            done.show(
              intl.formatMessage(isNew ? doneMarkMessages.added : doneMarkMessages.saved),
              rule.alias,
            );
          }}
        />
      ) : null}
    </Box>
  );
}

function MappingRow({
  alias,
  target,
  isTargetOff,
  note,
  status,
  actions,
  mark,
  flash,
}: {
  alias: string;
  target: string;
  isTargetOff: boolean;
  note?: ReactNode;
  status: ReactNode;
  actions: ReactNode;
  /** "Saved" or "Removed", beside the alias. */
  mark?: ReactNode;
  flash?: boolean;
}) {
  return (
    <TableRow alignY="top" flash={flash}>
      <TableRowHeader weight="regular" mono>
        <Row
          tagName="span"
          spacing="1u"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          {alias}
          {mark}
        </Row>
      </TableRowHeader>
      <TableCell>
        <Row
          tagName="span"
          spacing="1u"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          <Language locale={target} />
          {isTargetOff ? (
            <Badge intent="warning" appearance="muted">
              <FormattedMessage {...messages.targetOff} />
            </Badge>
          ) : null}
        </Row>
        {isTargetOff ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage
              {...messages.targetOffHelp}
              values={{ language: getLocaleLabel(target) }}
            />
          </TypographyP>
        ) : null}
        {note ? (
          <TypographyP size="small" tone="subtle">
            {note}
          </TypographyP>
        ) : null}
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.columnStatus} />}>{status}</TableCell>
      {actions ? <TableCell align="end">{actions}</TableCell> : null}
    </TableRow>
  );
}

function MappingDialog({
  delivery,
  initial,
  onEditExisting,
  onOpenSettings,
  onClose,
  onSave,
}: {
  delivery: LanguageDelivery;
  initial: MappingRule;
  onEditExisting: (rule: MappingRule) => void;
  onOpenSettings: () => void;
  onClose: () => void;
  /** Closes the dialog. */
  onSave: (rule: MappingRule) => Promise<void>;
}) {
  const intl = useIntl();
  const locales = delivery.locales
    .filter((locale) => locale.isInNextRelease)
    .map((locale) => locale.locale);
  const [alias, setAlias] = useState(initial.alias);
  const [target, setTarget] = useState(initial.target);
  // A rule whose language was removed opens with its problem already shown.
  const [isChecked, setIsChecked] = useState(
    initial.replaces !== undefined && !locales.includes(initial.target),
  );
  const others = delivery.mappings.filter((mapping) => mapping.alias !== initial.replaces);
  const problem = checkOtaLocaleAlias({
    alias: alias.trim(),
    target,
    locales,
    aliases: Object.fromEntries(others.map((mapping) => [mapping.alias, mapping.target])),
  });
  const shown = isChecked ? problem : null;
  const duplicate =
    shown?.code === "duplicate_alias"
      ? others.find((mapping) => mapping.alias === shown.alias)
      : undefined;
  const exportCode = Object.values([
    ...delivery.exportCodes,
    ...delivery.mappings.flatMap((mapping) => mapping.overridesExportCode ?? []),
  ]).find(({ code }) => normalizeOtaLocale(code) === normalizeOtaLocale(alias));

  const [error, setError] = useState<unknown>(null);
  const save = useAction({
    onStart: () => setError(null),
    run: onSave,
    onFail: (_rule, reason) => setError(reason),
  });

  const aliasError =
    shown?.code === "invalid_alias"
      ? intl.formatMessage(messages.aliasInvalid)
      : shown?.code === "duplicate_alias"
        ? intl.formatMessage(messages.aliasDuplicate, {
            alias: alias.trim(),
            existing: shown.alias,
          })
        : shown?.code === "alias_matches_target"
          ? intl.formatMessage(messages.aliasSame, { alias: alias.trim(), target })
          : null;
  const isTargetRemoved = target !== "" && !locales.includes(target);
  const targetError =
    shown?.code !== "invalid_alias_target"
      ? null
      : isTargetRemoved
        ? intl.formatMessage(messages.targetInvalid, { locale: target })
        : intl.formatMessage(messages.targetRequired);
  const aliasLabel = intl.formatMessage(messages.aliasLabel);
  const targetLabel = intl.formatMessage(messages.targetLabel);

  return (
    <FormDialog
      open
      onOpenChange={(open) => (open || save.isPending ? undefined : onClose())}
      title={
        <FormattedMessage
          {...(initial.replaces === undefined ? messages.addTitle : messages.editTitle)}
        />
      }
      description={<FormattedMessage {...messages.editorDescription} />}
      showDescription
      errors={
        shown?.code === "too_many_aliases" ? [intl.formatMessage(messages.tooMany)] : undefined
      }
      failure={
        error ? (
          <FailureNotice
            title={intl.formatMessage(messages.saveRuleFailed)}
            reason={error instanceof DistributionRefusal ? error.message : undefined}
          />
        ) : null
      }
      note={
        exportCode ? <FormattedMessage {...messages.overrideNote} values={exportCode} /> : undefined
      }
      otherAction={
        duplicate ? (
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              onEditExisting({
                alias: duplicate.alias,
                target: duplicate.target,
                replaces: duplicate.alias,
              })
            }
          >
            <FormattedMessage {...messages.editExisting} />
          </Button>
        ) : isTargetRemoved ? (
          <Button type="button" variant="outline" onClick={onOpenSettings}>
            <FormattedMessage {...messages.openSettings} />
          </Button>
        ) : undefined
      }
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={save.isPending}
      onSubmit={() => {
        setIsChecked(true);
        if (!problem) save.start({ alias: alias.trim(), target, replaces: initial.replaces });
      }}
    >
      <OptionRow
        label={aliasLabel}
        error={aliasError}
        help={aliasError ? null : <FormattedMessage {...messages.aliasHint} />}
      >
        <OptionInput
          autoFocus
          label={aliasLabel}
          icon={
            alias.trim() ? (
              // Apps also ask with an underscore, as in pt_AO.
              <LanguageFlag locale={alias.trim().replaceAll("_", "-")} />
            ) : (
              <TranslateIcon />
            )
          }
          value={alias}
          autoCapitalize="off"
          spellCheck={false}
          disabled={save.isPending}
          invalid={aliasError !== null}
          onValueChange={setAlias}
        />
      </OptionRow>
      <OptionRow
        label={targetLabel}
        error={targetError}
        help={
          locales.includes(target) && !delivery.next.languages.includes(target) ? (
            <FormattedMessage
              {...messages.targetOffNote}
              values={{ language: getLocaleLabel(target) }}
            />
          ) : null
        }
      >
        <LocaleMenu
          showCaret
          name={targetLabel}
          value={target || null}
          placeholder={intl.formatMessage(messages.targetPlaceholder)}
          icon={<TranslateIcon />}
          locales={locales}
          disabled={save.isPending}
          onValueChange={setTarget}
        />
      </OptionRow>
    </FormDialog>
  );
}

function ResolutionName({ rules, requested }: { rules: LocaleRules; requested: string }) {
  const { locale } = resolveOtaLocale(
    { languages: rules.languages, language_mapping: rules.languageMapping },
    requested,
  );
  return locale ? <Language locale={locale} /> : <FormattedMessage {...messages.resultBundled} />;
}

const STEP_MESSAGES = {
  mapping: messages.stepMapping,
  exact: messages.stepExact,
  language: messages.stepLanguage,
  bundled: messages.stepBundled,
} as const;

function Resolution({
  rules,
  requested,
  exportCodes,
}: {
  rules: LocaleRules;
  requested: string;
  exportCodes: LanguageDelivery["exportCodes"];
}) {
  const { mapping, step } = resolveOtaLocale(
    { languages: rules.languages, language_mapping: rules.languageMapping },
    requested,
  );
  const isProjectRule = exportCodes.some(
    ({ code, locale }) => code === requested && locale === mapping?.target,
  );
  return (
    <>
      <Text weight="medium" size="inherit">
        <ResolutionName rules={rules} requested={requested} />
      </Text>
      <Text tone="subtle" size="inherit">
        <FormattedMessage
          {...(step === "mapping" && isProjectRule ? messages.stepProject : STEP_MESSAGES[step])}
        />
      </Text>
      {mapping && !mapping.isEnabled ? (
        <Text tone="subtle" size="inherit">
          <FormattedMessage {...messages.stepMappingOff} values={{ target: mapping.target }} />
        </Text>
      ) : null}
    </>
  );
}

/** Follows the SDKs' matching steps for one locale, now and after the next release. */
function LocaleTester({ delivery }: { delivery: LanguageDelivery }) {
  const intl = useIntl();
  const [input, setInput] = useState("");
  const [requested, setRequested] = useState<string | null>(null);
  const isMissing = requested === "";
  return (
    <Box
      tagName="section"
      display="grid"
      spacing="1.5u"
      aria-label={intl.formatMessage(messages.testTitle)}
    >
      <Box display="grid" spacing="0.5u">
        <Title tagName="h3" typographyRole="group-title">
          <FormattedMessage {...messages.testTitle} />
        </Title>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.testHelp} />
        </TypographyP>
      </Box>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setRequested(input.trim());
        }}
      >
        <Field density="compact" width="md">
          <FieldLabel htmlFor="mapping-test">
            <FormattedMessage {...messages.testLabel} />
          </FieldLabel>
          <Input
            id="mapping-test"
            value={input}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            dir="ltr"
            aria-invalid={isMissing}
            aria-describedby={isMissing ? "mapping-test-error" : undefined}
            onChange={(event) => setInput(event.target.value)}
          />
        </Field>
        <Button type="submit" variant="outline">
          <FormattedMessage {...messages.testButton} />
        </Button>
      </form>
      {isMissing ? (
        <FieldError id="mapping-test-error">
          <FormattedMessage {...messages.testEmpty} />
        </FieldError>
      ) : null}
      <Box aria-live="polite">
        {requested ? (
          <DescriptionList layout="stacked" columns={3} frame="muted">
            <DescriptionItem label={<FormattedMessage {...messages.resultRequested} />} mono>
              {requested}
            </DescriptionItem>
            <DescriptionItem
              label={
                delivery.live ? (
                  <FormattedMessage
                    {...messages.resultLive}
                    values={{ release: delivery.live.sequence }}
                  />
                ) : (
                  <FormattedMessage {...messages.liveNow} />
                )
              }
            >
              {delivery.live ? (
                <Resolution
                  rules={delivery.live}
                  requested={requested}
                  exportCodes={delivery.exportCodes}
                />
              ) : (
                <FormattedMessage {...messages.resultNotLive} />
              )}
            </DescriptionItem>
            <DescriptionItem label={<FormattedMessage {...messages.afterRelease} />}>
              <Resolution
                rules={delivery.next}
                requested={requested}
                exportCodes={delivery.exportCodes}
              />
            </DescriptionItem>
          </DescriptionList>
        ) : null}
      </Box>
    </Box>
  );
}
