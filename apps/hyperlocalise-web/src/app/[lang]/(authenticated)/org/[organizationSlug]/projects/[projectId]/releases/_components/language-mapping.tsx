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
import { ArrowLeftIcon, InfoIcon, PlusIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TypographyP } from "@/components/ui/typography";
import { getLocaleLabel } from "@/lib/i18n/locales";
import type { OtaDelivery, OtaLocaleRules } from "@/lib/ota/delivery";
import {
  checkOtaLocaleAlias,
  normalizeOtaLocale,
  resolveOtaLocale,
} from "@/lib/ota/locale-delivery";

import { deleteMapping, deliveryQueryKey, saveMapping, useDeliveryQuery } from "./delivery-api";
import { DeliveryLoadState } from "./distribution-delivery";
import { distributionDeliveryMessages as messages } from "./distribution-delivery.messages";
import { DistributionRequestError, type DistributionsScope } from "./distributions-api";
import type { OtaDistributionView } from "./releases-overview-model";

type Mapping = OtaDelivery["mappings"][number];
/** `replaces` is the saved rule being edited; without it the rule is new. */
type Editing = { alias: string; target: string; replaces?: string };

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
  const [removing, setRemoving] = useState<Mapping | null>(null);
  const param = { ...scope, distributionId: distribution.id };

  function applyChange(delivery: OtaDelivery) {
    queryClient.setQueryData(deliveryQueryKey(scope, distribution.id), delivery);
    void onChanged().catch(() => undefined);
  }

  if (!query.data) {
    return <DeliveryLoadState query={query} />;
  }
  const delivery = query.data;
  const pendingCount =
    delivery.mappings.filter((mapping) => mapping.status === "pending").length +
    delivery.removedMappings.length;
  const isEmpty =
    delivery.mappings.length + delivery.removedMappings.length + delivery.exportCodes.length === 0;

  return (
    <section className="grid gap-6" aria-label={intl.formatMessage(messages.openMapping)}>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={intl.formatMessage(messages.back)}
              onClick={onBack}
            >
              <ArrowLeftIcon className="rtl:rotate-180" />
            </Button>
            <h3 className="text-sm font-medium">
              <FormattedMessage {...messages.openMapping} />
            </h3>
          </div>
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
        </div>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.mappingHelp} />
        </TypographyP>
      </div>

      {pendingCount > 0 ? (
        <Alert announce="static" intent="info">
          <InfoIcon />
          <AlertTitle>
            <FormattedMessage {...messages.pendingTitle} values={{ count: pendingCount }} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage {...messages.pendingDescription} />
          </AlertDescription>
          {canEdit ? (
            <AlertAction>
              <Button type="button" size="sm" variant="outline" onClick={onReview}>
                <FormattedMessage {...messages.review} />
              </Button>
            </AlertAction>
          ) : null}
        </Alert>
      ) : null}

      {isEmpty ? (
        <Empty className="border">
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
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-xl text-sm">
            <thead className="bg-muted/50 text-left text-muted-foreground rtl:text-right">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">
                  <FormattedMessage {...messages.columnRequests} />
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  <FormattedMessage {...messages.columnTarget} />
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  <FormattedMessage {...messages.columnStatus} />
                </th>
                {canEdit ? <td className="px-4 py-2" /> : null}
              </tr>
            </thead>
            <tbody className="divide-y">
              {delivery.mappings.map((mapping) => (
                <MappingRow
                  key={`rule:${mapping.alias}`}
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
                      <Badge intent="success">
                        <FormattedMessage {...messages.statusLive} />
                      </Badge>
                    ) : mapping.status === "pending" ? (
                      <Badge intent="warning">
                        <FormattedMessage {...messages.nextRelease} />
                      </Badge>
                    ) : (
                      <Badge intent="destructive">
                        <FormattedMessage {...messages.statusUnmatched} />
                      </Badge>
                    )
                  }
                  actions={
                    canEdit ? (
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
                          onClick={() => setRemoving(mapping)}
                        >
                          <FormattedMessage {...messages.remove} />
                        </Button>
                      </>
                    ) : null
                  }
                />
              ))}
              {delivery.exportCodes.map(({ code, locale }) => (
                <MappingRow
                  key={`project:${code}`}
                  alias={code}
                  target={locale}
                  isTargetOff={!delivery.next.languages.includes(locale)}
                  status={
                    <Badge intent="neutral">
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
              {delivery.removedMappings.map(({ alias, target }) => (
                <MappingRow
                  key={`removed:${alias}`}
                  alias={alias}
                  target={target}
                  isTargetOff={false}
                  status={
                    <Badge intent="warning">
                      <FormattedMessage {...messages.statusRemoved} />
                    </Badge>
                  }
                  actions={null}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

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
          onSaved={applyChange}
        />
      ) : null}
      {removing ? (
        <RemoveMappingDialog
          param={param}
          delivery={delivery}
          mapping={removing}
          onClose={() => setRemoving(null)}
          onRemoved={applyChange}
        />
      ) : null}
    </section>
  );
}

function MappingRow({
  alias,
  target,
  isTargetOff,
  note,
  status,
  actions,
}: {
  alias: string;
  target: string;
  isTargetOff: boolean;
  note?: ReactNode;
  status: ReactNode;
  actions: ReactNode;
}) {
  return (
    <tr>
      <th
        scope="row"
        className="px-4 py-2 text-left align-top font-mono text-xs font-normal rtl:text-right"
      >
        {alias}
      </th>
      <td className="px-4 py-2 align-top">
        <span className="flex flex-wrap items-center gap-2">
          {localeName(target)}
          {isTargetOff ? (
            <Badge intent="warning">
              <FormattedMessage {...messages.targetOff} />
            </Badge>
          ) : null}
        </span>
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
      </td>
      <td className="px-4 py-2 align-top">{status}</td>
      {actions ? <td className="px-4 py-2 text-right rtl:text-left">{actions}</td> : null}
    </tr>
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
  onSaved: (delivery: OtaDelivery) => void;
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
      onSaved(saved);
      toast.success(intl.formatMessage(messages.mappingSaved));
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
      <DialogContent className="sm:max-w-md">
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
          <Field className="gap-1.5">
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
              aria-describedby={aliasError ? "mapping-alias-error" : "mapping-alias-hint"}
              onChange={(event) => setAlias(event.target.value)}
            />
            {aliasError ? (
              <FieldError id="mapping-alias-error">{aliasError}</FieldError>
            ) : (
              <FieldDescription id="mapping-alias-hint">
                <FormattedMessage {...messages.aliasHint} />
              </FieldDescription>
            )}
          </Field>
          <Field className="gap-1.5">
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
                aria-describedby={targetError ? "mapping-target-error" : undefined}
              >
                <SelectValue placeholder={intl.formatMessage(messages.targetPlaceholder)}>
                  {target ? localeName(target) : null}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {locales.map((locale) => (
                  <SelectItem key={locale} value={locale} label={localeName(locale)}>
                    {localeName(locale)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {targetError ? <FieldError id="mapping-target-error">{targetError}</FieldError> : null}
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
              <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
                <FormattedMessage
                  {...(save.isPending
                    ? messages.saving
                    : save.isError
                      ? messages.retry
                      : messages.save)}
                />
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveMappingDialog({
  param,
  delivery,
  mapping,
  onClose,
  onRemoved,
}: {
  param: DistributionsScope & { distributionId: string };
  delivery: OtaDelivery;
  mapping: Mapping;
  onClose: () => void;
  onRemoved: (delivery: OtaDelivery) => void;
}) {
  const intl = useIntl();
  const remove = useMutation({
    mutationFn: () => deleteMapping(param, mapping.alias, intl.formatMessage(messages.saveFailed)),
    onSuccess: (saved) => {
      onRemoved(saved);
      toast.success(intl.formatMessage(messages.mappingRemoved));
      onClose();
    },
  });
  // The rule may hide a project export code, which applies again once the rule is gone.
  const wanted = normalizeOtaLocale(mapping.alias);
  const languageMapping = Object.fromEntries(
    Object.entries(delivery.next.languageMapping).filter(
      ([code]) => normalizeOtaLocale(code) !== wanted,
    ),
  );
  if (mapping.overridesExportCode) {
    languageMapping[mapping.overridesExportCode.code] = mapping.overridesExportCode.locale;
  }
  return (
    <Dialog open onOpenChange={(open) => (open || remove.isPending ? undefined : onClose())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.removeTitle} values={{ alias: mapping.alias }} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.removeDescription} />
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-lg border px-4 py-3 text-sm">
          {delivery.live ? (
            <>
              <dt className="text-muted-foreground">
                <FormattedMessage {...messages.liveNow} />
              </dt>
              <dd>
                <ResolutionName rules={delivery.live} requested={mapping.alias} />
              </dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">
            <FormattedMessage {...messages.afterRelease} />
          </dt>
          <dd>
            <ResolutionName
              rules={{ ...delivery.next, languageMapping }}
              requested={mapping.alias}
            />
          </dd>
        </dl>
        {remove.isError ? (
          <FieldError>
            {remove.error instanceof DistributionRequestError
              ? remove.error.message
              : intl.formatMessage(messages.saveFailed)}
          </FieldError>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={remove.isPending} onClick={onClose}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={remove.isPending}
            aria-busy={remove.isPending}
            onClick={() => remove.mutate()}
          >
            <FormattedMessage
              {...(remove.isPending ? messages.removing : messages.removeConfirm)}
            />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResolutionName({ rules, requested }: { rules: OtaLocaleRules; requested: string }) {
  const { locale } = resolveOtaLocale(
    { languages: rules.languages, language_mapping: rules.languageMapping },
    requested,
  );
  return locale ? localeName(locale) : <FormattedMessage {...messages.resultBundled} />;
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
      <p className="font-medium">
        <ResolutionName rules={rules} requested={requested} />
      </p>
      <p className="text-muted-foreground">
        <FormattedMessage
          {...(step === "mapping" && isProjectRule ? messages.stepProject : STEP_MESSAGES[step])}
        />
      </p>
      {mapping && !mapping.isEnabled ? (
        <p className="text-muted-foreground">
          <FormattedMessage {...messages.stepMappingOff} values={{ target: mapping.target }} />
        </p>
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
    <section className="grid gap-3" aria-label={intl.formatMessage(messages.testTitle)}>
      <div className="grid gap-1">
        <h3 className="text-sm font-medium">
          <FormattedMessage {...messages.testTitle} />
        </h3>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.testHelp} />
        </TypographyP>
      </div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setRequested(input.trim());
        }}
      >
        <Field className="w-full max-w-60 gap-1.5">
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
      <div aria-live="polite">
        {requested ? (
          <dl className="grid gap-4 rounded-lg border bg-muted/50 px-4 py-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">
                <FormattedMessage {...messages.resultRequested} />
              </dt>
              <dd className="font-mono break-all">{requested}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                {delivery.live ? (
                  <FormattedMessage
                    {...messages.resultLive}
                    values={{ release: delivery.live.sequence }}
                  />
                ) : (
                  <FormattedMessage {...messages.liveNow} />
                )}
              </dt>
              <dd>
                {delivery.live ? (
                  <Resolution
                    rules={delivery.live}
                    requested={requested}
                    exportCodes={delivery.exportCodes}
                  />
                ) : (
                  <FormattedMessage {...messages.resultNotLive} />
                )}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                <FormattedMessage {...messages.afterRelease} />
              </dt>
              <dd>
                <Resolution
                  rules={delivery.next}
                  requested={requested}
                  exportCodes={delivery.exportCodes}
                />
              </dd>
            </div>
          </dl>
        ) : null}
      </div>
    </section>
  );
}
