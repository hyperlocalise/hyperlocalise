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
import { useState, type ReactNode } from "react";
import {
  ArrowCounterClockwiseIcon,
  ArrowLeftIcon,
  InfoIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useRemovedRow } from "@/hooks/use-removed-row";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { getLocaleLabel } from "@/lib/i18n/locales";
import type { OtaDelivery, OtaLocaleRules } from "@/lib/ota/delivery";
import {
  checkOtaLocaleAlias,
  normalizeOtaLocale,
  resolveOtaLocale,
} from "@/lib/ota/locale-delivery";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { Language } from "@/components/ui/language";

import { deleteMapping, deliveryQueryKey, saveMapping, useDeliveryQuery } from "./delivery-api";
import { DeliveryLoadState } from "./distribution-delivery";
import { distributionDeliveryMessages as messages } from "./distribution-delivery.messages";
import { DistributionRequestError, type DistributionsScope } from "./distributions-api";
import type { OtaDistributionView } from "./releases-overview-model";

type Mapping = OtaDelivery["mappings"][number];
const NO_MAPPINGS: Mapping[] = [];
const mappingAlias = (mapping: Mapping) => mapping.alias;
type Rule = Pick<Mapping, "alias" | "target">;
/** `replaces` is the saved rule being edited; without it the rule is new. */
type Editing = { alias: string; target: string; replaces?: string };

/** A rule can't come back once its language has left the distribution. */
function canRestore(delivery: OtaDelivery, target: string) {
  return delivery.locales.some(
    ({ locale, isInNextRelease }) => locale === target && isInNextRelease,
  );
}

function localeName(locale: string) {
  return `${getLocaleLabel(locale)} · ${locale}`;
}

/** Rules that decide which language an app gets for a locale. They apply on the next release. */
export function LanguageMapping({
  scope,
  distribution,
  canEdit,
  onBack,
  onOpenSettings,
  onReview,
  onChanged,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  canEdit: boolean;
  onBack: () => void;
  onOpenSettings: () => void;
  onReview: () => void;
  onChanged: () => Promise<void>;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const query = useDeliveryQuery(scope, distribution.id);
  const [editing, setEditing] = useState<Editing | null>(null);
  const param = { ...scope, distributionId: distribution.id };
  const done = useDoneMark();
  const mappingRows = useRemovedRow(query.data?.mappings ?? NO_MAPPINGS, mappingAlias);

  function applyChange(delivery: OtaDelivery) {
    queryClient.setQueryData(deliveryQueryKey(scope, distribution.id), delivery);
    void onChanged().catch(() => undefined);
  }

  const failure = useFailureNotice();
  const remove = useMutation({
    onMutate: failure.clear,
    mutationFn: ({ alias }: Mapping) =>
      deleteMapping(param, alias, intl.formatMessage(messages.saveFailed)),
    onSuccess: (saved, mapping) => {
      mappingRows.remove(mapping, intl.formatMessage(doneMarkMessages.removed), {
        canUndo: canRestore(saved, mapping.target),
      });
      applyChange(saved);
    },
    onError: (error) => failure.show(intl.formatMessage(messages.removeFailed), error),
  });
  const restore = useMutation({
    onMutate: failure.clear,
    mutationFn: ({ alias, target }: Rule) =>
      saveMapping(param, { alias, target }, intl.formatMessage(messages.saveFailed)),
    onSuccess: (saved, { alias }) => {
      if (mappingRows.markAt(alias)) mappingRows.clear();
      applyChange(saved);
      done.show(intl.formatMessage(doneMarkMessages.restored), alias);
    },
    onError: (error) => failure.show(intl.formatMessage(messages.restoreFailed), error),
  });

  if (!query.data) {
    return <DeliveryLoadState query={query} />;
  }
  const delivery = query.data;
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
              pending={restore.isPending && restore.variables.alias === alias}
              disabled={restore.isPending}
              aria-label={intl.formatMessage(messages.undoRemoveLabel, { alias })}
              onClick={() => restore.mutate({ alias, target })}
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
              <ArrowLeftIcon className="rtl:rotate-180" />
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
        <Table minWidth="medium" frame="outline">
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
                          onClick={() => remove.mutate(mapping)}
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
          param={param}
          delivery={delivery}
          initial={editing}
          onEditExisting={setEditing}
          onOpenSettings={() => {
            setEditing(null);
            onOpenSettings();
          }}
          onClose={() => setEditing(null)}
          onSaved={(saved, alias) => {
            applyChange(saved);
            const isNew = editing.replaces === undefined;
            done.show(
              intl.formatMessage(isNew ? doneMarkMessages.added : doneMarkMessages.saved),
              alias,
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
      <TableCell>{status}</TableCell>
      {actions ? <TableCell align="end">{actions}</TableCell> : null}
    </TableRow>
  );
}

function MappingDialog({
  param,
  delivery,
  initial,
  onEditExisting,
  onOpenSettings,
  onClose,
  onSaved,
}: {
  param: DistributionsScope & { distributionId: string };
  delivery: OtaDelivery;
  initial: Editing;
  onEditExisting: (rule: Editing) => void;
  onOpenSettings: () => void;
  onClose: () => void;
  onSaved: (delivery: OtaDelivery, alias: string) => void;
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

  const save = useMutation({
    mutationFn: () =>
      saveMapping(
        param,
        { alias: alias.trim(), target, replaces: initial.replaces },
        intl.formatMessage(messages.saveFailed),
      ),
    onSuccess: (saved) => {
      onSaved(saved, alias.trim());
      onClose();
    },
  });

  const aliasError =
    shown?.code === "invalid_alias" ? (
      <FormattedMessage {...messages.aliasInvalid} />
    ) : shown?.code === "duplicate_alias" ? (
      <FormattedMessage
        {...messages.aliasDuplicate}
        values={{ alias: alias.trim(), existing: shown.alias }}
      />
    ) : shown?.code === "alias_matches_target" ? (
      <FormattedMessage {...messages.aliasSame} values={{ alias: alias.trim(), target }} />
    ) : null;
  const isTargetRemoved = target !== "" && !locales.includes(target);
  const targetError =
    shown?.code !== "invalid_alias_target" ? null : isTargetRemoved ? (
      <FormattedMessage {...messages.targetInvalid} values={{ locale: target }} />
    ) : (
      <FormattedMessage {...messages.targetRequired} />
    );

  return (
    <Dialog open onOpenChange={(open) => (open || save.isPending ? undefined : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setIsChecked(true);
            if (!problem) {
              save.mutate();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage
                {...(initial.replaces === undefined ? messages.addTitle : messages.editTitle)}
              />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.editorDescription} />
            </DialogDescription>
          </DialogHeader>
          <Field density="compact">
            <FieldLabel htmlFor="mapping-alias">
              <FormattedMessage {...messages.aliasLabel} />
            </FieldLabel>
            <Input
              id="mapping-alias"
              value={alias}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              dir="ltr"
              aria-invalid={aliasError !== null}
              onChange={(event) => setAlias(event.target.value)}
            />
            {aliasError ? (
              <FieldError>{aliasError}</FieldError>
            ) : (
              <FieldDescription>
                <FormattedMessage {...messages.aliasHint} />
              </FieldDescription>
            )}
          </Field>
          <Field density="compact">
            <FieldLabel id="mapping-target-label">
              <FormattedMessage {...messages.targetLabel} />
            </FieldLabel>
            <Select
              value={target}
              onValueChange={(next) => {
                if (next) {
                  setTarget(next);
                }
              }}
            >
              <SelectTrigger
                width="full"
                aria-labelledby="mapping-target-label"
                aria-invalid={targetError !== null}
              >
                <SelectValue placeholder={intl.formatMessage(messages.targetPlaceholder)}>
                  {target ? <Language locale={target} /> : null}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {locales.map((locale) => (
                  <SelectItem key={locale} value={locale} label={localeName(locale)}>
                    <Language locale={locale} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {targetError ? <FieldError>{targetError}</FieldError> : null}
          </Field>
          {exportCode ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.overrideNote} values={exportCode} />
            </TypographyP>
          ) : null}
          {locales.includes(target) && !delivery.next.languages.includes(target) ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage
                {...messages.targetOffNote}
                values={{ language: getLocaleLabel(target) }}
              />
            </TypographyP>
          ) : null}
          {shown?.code === "too_many_aliases" ? (
            <FieldError>
              <FormattedMessage {...messages.tooMany} />
            </FieldError>
          ) : save.isError ? (
            <FieldError>
              {save.error instanceof DistributionRequestError
                ? save.error.message
                : intl.formatMessage(messages.saveFailed)}
            </FieldError>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            {isTargetRemoved ? (
              <Button type="button" variant="outline" onClick={onOpenSettings}>
                <FormattedMessage {...messages.openSettings} />
              </Button>
            ) : null}
            {duplicate ? (
              <Button
                type="button"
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
            ) : (
              <Button
                type="submit"
                pending={save.isPending}
                pendingLabel={<FormattedMessage {...messages.saving} />}
              >
                <FormattedMessage {...(save.isError ? messages.retry : messages.save)} />
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResolutionName({ rules, requested }: { rules: OtaLocaleRules; requested: string }) {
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
  rules: OtaLocaleRules;
  requested: string;
  exportCodes: OtaDelivery["exportCodes"];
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
function LocaleTester({ delivery }: { delivery: OtaDelivery }) {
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
