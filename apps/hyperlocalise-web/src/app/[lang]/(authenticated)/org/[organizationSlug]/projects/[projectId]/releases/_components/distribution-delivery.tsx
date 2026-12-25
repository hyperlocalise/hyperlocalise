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
import { ArrowsLeftRightIcon, PencilSimpleIcon, WarningIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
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
import { getLocaleLabel } from "@/lib/i18n/locales";
import type { OtaDelivery } from "@/lib/ota/delivery";
import {
  OTA_MAX_DISPLAY_NAME_LENGTH,
  normalizeOtaLocale,
  resolveOtaLocale,
} from "@/lib/ota/locale-delivery";
import { List, ListItem } from "@/components/ui/list";
import { Language, LanguageFlag } from "@/components/ui/language";

import {
  deliveryQueryKey,
  updateLocale,
  useDeliveryQuery,
  type LocaleChangeResult,
} from "./delivery-api";
import { AffectedExperiments } from "./distribution-change-dialogs";
import { distributionDeliveryMessages as messages } from "./distribution-delivery.messages";
import {
  DistributionRequestError,
  useDistributionImpactQuery,
  type DistributionsScope,
} from "./distributions-api";
import type { OtaDistributionView } from "./releases-overview-model";

type DeliveryLocale = OtaDelivery["locales"][number];
type AvailabilityChange = { locale: string; enabled: boolean };

/** Loading and failure of the delivery settings, shared by both Delivery views. */
export function DeliveryLoadState({ query }: { query: ReturnType<typeof useDeliveryQuery> }) {
  if (query.isPending) {
    return (
      <Box aria-busy="true">
        <Skeleton height={48} width="full" />
      </Box>
    );
  }
  return (
    <LoadError
      size="compact"
      title={<FormattedMessage {...messages.loadFailed} />}
      onRetry={() => void query.refetch()}
    />
  );
}

/** App locales that get `locale` now, and what each gets once it is off. */
export function requestsAffectedByTurningOff(delivery: OtaDelivery, locale: string) {
  const rules =
    delivery.live && delivery.live.languages.includes(locale) ? delivery.live : delivery.next;
  const before = { languages: rules.languages, language_mapping: rules.languageMapping };
  const after = { ...before, languages: before.languages.filter((value) => value !== locale) };
  const requested = new Set([
    locale,
    // Apps often ask for the language alone, such as `fr` for `fr-FR`.
    normalizeOtaLocale(locale).split("-")[0]!,
    ...Object.entries(rules.languageMapping)
      .filter(([, target]) => target === locale)
      .map(([alias]) => alias),
  ]);
  return [...requested]
    .filter((request) => resolveOtaLocale(before, request).locale === locale)
    .map((request) => ({ requested: request, locale: resolveOtaLocale(after, request).locale }));
}

/** Where "Saved" shows after a new display name. The switch uses the locale itself. */
const namePlace = (locale: string) => `name:${locale}`;

/** Which languages apps may load. A change reaches the live manifest without a release. */
export function DistributionDelivery({
  scope,
  distribution,
  canEdit,
  onOpenMapping,
  onChanged,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  canEdit: boolean;
  onOpenMapping: () => void;
  onChanged: () => Promise<void>;
}) {
  const intl = useIntl();
  const purgeFailure = useFailureNotice();
  const done = useDoneMark();
  /** What the last change means for apps, under the switch until the next change. */
  const [effect, setEffect] = useState<{ locale: string; text: MessageDescriptor } | null>(null);
  const queryClient = useQueryClient();
  const query = useDeliveryQuery(scope, distribution.id);
  const [turningOff, setTurningOff] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<DeliveryLocale | null>(null);
  const param = { ...scope, distributionId: distribution.id };

  const availability = useMutation({
    onMutate: () => {
      purgeFailure.clear();
      setEffect(null);
    },
    mutationFn: ({ locale, enabled }: AvailabilityChange) =>
      updateLocale(param, locale, { enabled }, intl.formatMessage(messages.saveFailed)),
    onSuccess: (result, change) => {
      queryClient.setQueryData(deliveryQueryKey(scope, distribution.id), result.delivery);
      announce(result, change);
    },
    onSettled: () => onChanged().catch(() => undefined),
  });

  function announce(result: LocaleChangeResult, { locale, enabled }: AvailabilityChange) {
    if (
      result.appliedToLiveRelease &&
      (result.cachePurge === "failed" || result.cachePurge === "not_configured")
    ) {
      purgeFailure.show(
        intl.formatMessage(messages.purgeFailed),
        intl.formatMessage(messages.purgeFailedReason),
      );
      return;
    }
    done.show(intl.formatMessage(doneMarkMessages.saved), locale);
    setEffect({
      locale,
      text: !result.appliedToLiveRelease
        ? messages.appliesNextRelease
        : enabled
          ? messages.turnedOn
          : messages.turnedOff,
    });
  }

  if (!query.data) {
    return <DeliveryLoadState query={query} />;
  }
  const delivery = query.data;
  // The switch moves at once and falls back to the saved setting when the change fails.
  const changing = availability.isPending ? availability.variables : null;
  const isEnabled = (locale: DeliveryLocale) =>
    changing?.locale === locale.locale ? changing.enabled : locale.isEnabled;
  const enabled = delivery.locales.filter(isEnabled);
  // The server's rule: apps must keep a language now, and after the next release.
  const enabledLive = enabled.filter((locale) => locale.isInLiveRelease);
  const enabledNext = enabled.filter((locale) => locale.isInNextRelease);
  const required = enabled.filter(
    (locale) =>
      (locale.isInLiveRelease && enabledLive.length === 1) ||
      (locale.isInNextRelease && enabledNext.length === 1),
  );
  const last = delivery.locales.length > 1 ? required[0] : undefined;
  // Turning on another language helps only when it is live too.
  const needsRelease =
    last?.isInLiveRelease &&
    enabledLive.length === 1 &&
    !delivery.locales.some((locale) => locale.isInLiveRelease && !isEnabled(locale));
  const failed = availability.isError
    ? { change: availability.variables, error: availability.error }
    : null;

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      aria-label={intl.formatMessage(messages.availabilityTitle)}
    >
      <Row
        spacing="1u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          <Title tagName="h3" typographyRole="group-title">
            <FormattedMessage {...messages.availabilityTitle} />
          </Title>
          <Badge intent="info" appearance="muted">
            <FormattedMessage
              {...messages.enabledCount}
              values={{ enabled: enabled.length, total: delivery.locales.length }}
            />
          </Badge>
        </Row>
        <Button type="button" size="sm" variant="outline" onClick={onOpenMapping}>
          <ArrowsLeftRightIcon data-icon="inline-start" />
          <FormattedMessage {...messages.openMapping} />
        </Button>
      </Row>
      <Box display="grid" spacing="0.5u">
        <TypographyP size="small" tone="subtle">
          <FormattedMessage
            {...(delivery.live ? messages.availabilityHelp : messages.unreleasedHelp)}
          />
        </TypographyP>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.displayNameHelp} />
        </TypographyP>
      </Box>

      {purgeFailure.notice}
      {failed ? (
        <AvailabilityProblem
          change={failed.change}
          error={failed.error}
          onRetry={() => availability.mutate(failed.change)}
        />
      ) : last && canEdit ? (
        <Alert announce="static" intent="warning">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage
              {...messages.lastTitle}
              values={{ language: getLocaleLabel(last.locale) }}
            />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage
              {...(needsRelease ? messages.lastLiveDescription : messages.lastDescription)}
              values={{ language: getLocaleLabel(last.locale) }}
            />
          </AlertDescription>
        </Alert>
      ) : null}

      <Table minWidth="large" frame="outline">
        <TableHeader background="muted">
          <TableRow>
            <TableHead>
              <FormattedMessage {...messages.columnLanguage} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...messages.columnDisplayName} />
            </TableHead>
            <TableHead numeric>
              <FormattedMessage {...messages.columnStrings} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...messages.columnAvailability} />
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {delivery.locales.map((locale) => {
            const language = getLocaleLabel(locale.locale);
            const isOn = isEnabled(locale);
            const isChanging = changing?.locale === locale.locale;
            const isLast = required.includes(locale);
            return (
              <TableRow key={locale.locale}>
                <TableRowHeader>
                  <Row
                    tagName="span"
                    spacing="1u"
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                    width="auto"
                  >
                    <Language locale={locale.locale} />
                    {!locale.isInNextRelease ? (
                      <Badge intent="warning" appearance="muted">
                        <FormattedMessage {...messages.dropped} />
                      </Badge>
                    ) : delivery.live && !locale.isInLiveRelease ? (
                      <Badge intent="info" appearance="muted">
                        <FormattedMessage {...messages.nextRelease} />
                      </Badge>
                    ) : null}
                  </Row>
                </TableRowHeader>
                <TableCell>
                  <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
                    <Text
                      tagName="span"
                      size="inherit"
                      minWidth="0"
                      breakBehavior="word"
                      tone={locale.displayName ? "inherit" : "subtle"}
                    >
                      {locale.displayName ?? intl.formatMessage(messages.noDisplayName)}
                    </Text>
                    {canEdit && locale.isInNextRelease ? (
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={intl.formatMessage(messages.editDisplayName, { language })}
                        onClick={() => setRenaming(locale)}
                      >
                        <PencilSimpleIcon />
                      </Button>
                    ) : null}
                    {done.markAt(namePlace(locale.locale))}
                  </Row>
                </TableCell>
                <TableCell numeric>
                  {locale.publishedStrings === null
                    ? "—"
                    : intl.formatNumber(locale.publishedStrings)}
                </TableCell>
                <TableCell>
                  <Row
                    tagName="span"
                    spacing="1u"
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                    width="auto"
                  >
                    <Switch
                      checked={isOn}
                      disabled={!canEdit || isLast || availability.isPending}
                      aria-label={intl.formatMessage(messages.switchLabel, { language })}
                      aria-busy={isChanging}
                      onCheckedChange={(next) =>
                        next
                          ? availability.mutate({ locale: locale.locale, enabled: true })
                          : setTurningOff(locale.locale)
                      }
                    />
                    <Text tagName="span" size="inherit" aria-live="polite">
                      <FormattedMessage
                        {...(isChanging ? messages.updating : isOn ? messages.on : messages.off)}
                      />
                    </Text>
                    {isLast ? (
                      <Badge intent="warning" appearance="muted">
                        <FormattedMessage {...messages.required} />
                      </Badge>
                    ) : null}
                    {done.markAt(locale.locale)}
                  </Row>
                  {effect?.locale === locale.locale ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage {...effect.text} />
                    </TypographyP>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {turningOff !== null ? (
        <TurnOffDialog
          scope={scope}
          distribution={distribution}
          delivery={delivery}
          locale={turningOff}
          onClose={() => setTurningOff(null)}
          onConfirm={() => {
            availability.mutate({ locale: turningOff, enabled: false });
            setTurningOff(null);
          }}
        />
      ) : null}
      {renaming ? (
        <DisplayNameDialog
          param={param}
          distributionName={distribution.name}
          locale={renaming}
          onClose={() => setRenaming(null)}
          onSaved={() => {
            done.show(intl.formatMessage(doneMarkMessages.saved), namePlace(renaming.locale));
            void onChanged().catch(() => undefined);
          }}
        />
      ) : null}
    </Box>
  );
}

function AvailabilityProblem({
  change,
  error,
  onRetry,
}: {
  change: AvailabilityChange;
  error: Error;
  onRetry: () => void;
}) {
  // Without an answer the change may have landed, so the title cannot say what is live.
  const isRefused = error instanceof DistributionRequestError;
  return (
    <Alert announce="urgent" intent="destructive">
      <WarningIcon />
      <AlertTitle>
        <FormattedMessage
          {...(!isRefused
            ? messages.unconfirmedTitle
            : change.enabled
              ? messages.failedOffTitle
              : messages.failedOnTitle)}
          values={{ language: getLocaleLabel(change.locale) }}
        />
      </AlertTitle>
      <AlertDescription>
        {isRefused ? error.message : <FormattedMessage {...messages.unconfirmedDescription} />}
      </AlertDescription>
      <AlertAction>
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          <FormattedMessage {...messages.retry} />
        </Button>
      </AlertAction>
    </Alert>
  );
}

function TurnOffDialog({
  scope,
  distribution,
  delivery,
  locale,
  onClose,
  onConfirm,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  delivery: OtaDelivery;
  locale: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const language = getLocaleLabel(locale);
  const impact = useDistributionImpactQuery(scope, distribution.id);
  const live = delivery.locales.find((item) => item.locale === locale);
  return (
    <ConfirmDialog
      open
      destructive
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={<FormattedMessage {...messages.disableTitle} values={{ language }} />}
      description={
        delivery.live && live?.isInLiveRelease ? (
          <FormattedMessage
            {...messages.disableLive}
            values={{
              distribution: distribution.name,
              language,
              count: live.publishedStrings ?? 0,
              release: delivery.live.sequence,
            }}
          />
        ) : (
          <FormattedMessage {...messages.disableNotLive} values={{ language }} />
        )
      }
      confirmDisabled={!impact.isSuccess}
      confirmLabel={<FormattedMessage {...messages.disableConfirm} values={{ language }} />}
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      onConfirm={onConfirm}
    >
      <Box tagName="section" display="grid" spacing="0.5u" textSize="small">
        <Title tagName="h3" typographyRole="group-title">
          <FormattedMessage {...messages.affectedRequests} />
        </Title>
        <List spacing="0.5u">
          {requestsAffectedByTurningOff(delivery, locale).map((request) => (
            <ListItem key={request.requested}>
              <LanguageFlag locale={request.requested} />{" "}
              <FormattedMessage
                {...(request.locale ? messages.requestFallsBackTo : messages.requestBundled)}
                values={{
                  requested: request.requested,
                  locale: request.locale ? <Language locale={request.locale} show="code" /> : null,
                }}
              />
            </ListItem>
          ))}
        </List>
      </Box>
      <AffectedExperiments scope={scope} query={impact} />
    </ConfirmDialog>
  );
}

function DisplayNameDialog({
  param,
  distributionName,
  locale,
  onClose,
  onSaved,
}: {
  param: DistributionsScope & { distributionId: string };
  distributionName: string;
  locale: DeliveryLocale;
  onClose: () => void;
  onSaved: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [name, setName] = useState(locale.displayName ?? "");
  const save = useMutation({
    mutationFn: () =>
      updateLocale(
        param,
        locale.locale,
        { displayName: name.trim() || null },
        intl.formatMessage(messages.saveFailed),
      ),
    onSuccess: (result) => {
      queryClient.setQueryData(deliveryQueryKey(param, param.distributionId), result.delivery);
      onClose();
      onSaved();
    },
  });
  return (
    <FormDialog
      open
      size="lg"
      onOpenChange={(open) => (open || save.isPending ? undefined : onClose())}
      title={<FormattedMessage {...messages.nameTitle} />}
      description={
        <FormattedMessage
          {...messages.nameDescription}
          values={{
            locale: <Language locale={locale.locale} show="code" />,
            distribution: distributionName,
          }}
        />
      }
      showDescription
      failure={
        save.isError ? (
          <FailureNotice
            title={intl.formatMessage(messages.saveFailed)}
            reason={save.error instanceof DistributionRequestError ? save.error.message : undefined}
          />
        ) : undefined
      }
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={save.isPending}
      onSubmit={() => save.mutate()}
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={getLocaleLabel(locale.locale)}
        value={name}
        maxLength={OTA_MAX_DISPLAY_NAME_LENGTH}
        disabled={save.isPending}
        onValueChange={setName}
      />
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.nameHint} />
      </TypographyP>
    </FormDialog>
  );
}
