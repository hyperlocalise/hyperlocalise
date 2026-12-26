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

import { NoValue } from "@/components/ui/no-value";
import { type ReactNode, useState } from "react";
import { ArrowsLeftRightIcon, PencilSimpleIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Language, LanguageFlag } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch, SwitchValue } from "@/components/ui/switch";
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
import { getLocaleLabel } from "@/lib/i18n/locales";
import { OTA_MAX_DISPLAY_NAME_LENGTH } from "@/lib/ota/locale-delivery";
import type { ReleaseLoad } from "@/packages/releases/browsing-distributions/release-load";
import { AffectedExperiments } from "@/packages/releases/changing-distributions/affected-experiments";
import {
  DistributionRefusal,
  type DistributionImpact,
  type ExperimentLink,
} from "@/packages/releases/changing-distributions/distribution-change";

import { distributionDeliveryMessages as messages } from "./distribution-delivery.messages";
import {
  requestsAffectedByTurningOff,
  type LanguageDelivery,
  type LocaleChange,
  type LocaleChangeResult,
} from "./language-delivery";

type DeliveryLocale = LanguageDelivery["locales"][number];
type AvailabilityChange = { locale: string; enabled: boolean };

/** Loading and failure of the delivery settings, in place of either view of them. */
export function DeliveryLoadState({ delivery: load }: { delivery: ReleaseLoad<LanguageDelivery> }) {
  if (load.isPending) {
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
      onRetry={() => void load.refetch()}
    />
  );
}

/** Where "Saved" shows after a new display name. The switch uses the locale itself. */
const namePlace = (locale: string) => `name:${locale}`;

/** Which languages apps may load. A change reaches the live manifest without a release. */
export function DistributionDelivery({
  distributionName,
  delivery,
  canEdit,
  renderWithImpact,
  renderExperimentLink,
  onOpenMapping,
  onChangeLocale,
}: {
  distributionName: string;
  delivery: LanguageDelivery;
  canEdit: boolean;
  /** Loads which experiments read the distribution, when a language is about to go off. */
  renderWithImpact: (render: (impact: ReleaseLoad<DistributionImpact>) => ReactNode) => ReactNode;
  renderExperimentLink: (link: ExperimentLink) => ReactNode;
  onOpenMapping: () => void;
  /** Rejects with a `DistributionRefusal` when nothing changed. */
  onChangeLocale: (locale: string, change: LocaleChange) => Promise<LocaleChangeResult>;
}) {
  const intl = useIntl();
  const purgeFailure = useFailureNotice();
  const done = useDoneMark();
  /** What the last change means for apps, under the switch until the next change. */
  const [effect, setEffect] = useState<{ locale: string; text: MessageDescriptor } | null>(null);
  const [turningOff, setTurningOff] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<DeliveryLocale | null>(null);

  const [failed, setFailed] = useState<{ change: AvailabilityChange; error: unknown } | null>(null);
  const availability = useAction({
    onStart: () => {
      purgeFailure.clear();
      setEffect(null);
      setFailed(null);
    },
    run: ({ locale, enabled }: AvailabilityChange) => onChangeLocale(locale, { enabled }),
    onDone: announce,
    onFail: (change, error) => setFailed({ change, error }),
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

  // The switch moves at once and falls back to the saved setting when the change fails.
  const changing = availability.input ?? null;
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
          onRetry={() => availability.start(failed.change)}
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

      <Table minWidth="large" stackBelow="small" frame="outline">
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
                <TableCell label={<FormattedMessage {...messages.columnDisplayName} />}>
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
                <TableCell label={<FormattedMessage {...messages.columnStrings} />} numeric>
                  {locale.publishedStrings === null ? (
                    <NoValue />
                  ) : (
                    intl.formatNumber(locale.publishedStrings)
                  )}
                </TableCell>
                <TableCell label={<FormattedMessage {...messages.columnAvailability} />}>
                  <Row
                    tagName="span"
                    spacing="1u"
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                    width="auto"
                  >
                    {canEdit ? (
                      <>
                        <Switch
                          checked={isOn}
                          disabled={isLast || availability.isPending}
                          aria-label={intl.formatMessage(messages.switchLabel, { language })}
                          aria-busy={isChanging}
                          onCheckedChange={(next) =>
                            next
                              ? availability.start({ locale: locale.locale, enabled: true })
                              : setTurningOff(locale.locale)
                          }
                        />
                        <Text tagName="span" size="inherit" aria-live="polite">
                          <FormattedMessage
                            {...(isChanging
                              ? messages.updating
                              : isOn
                                ? messages.on
                                : messages.off)}
                          />
                        </Text>
                      </>
                    ) : (
                      <SwitchValue checked={isOn} />
                    )}
                    {canEdit && isLast ? (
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

      {turningOff !== null
        ? renderWithImpact((impact) => (
            <TurnOffDialog
              distributionName={distributionName}
              delivery={delivery}
              locale={turningOff}
              impact={impact}
              renderExperimentLink={renderExperimentLink}
              onClose={() => setTurningOff(null)}
              onConfirm={() => {
                availability.start({ locale: turningOff, enabled: false });
                setTurningOff(null);
              }}
            />
          ))
        : null}
      {renaming ? (
        <DisplayNameDialog
          distributionName={distributionName}
          locale={renaming}
          onClose={() => setRenaming(null)}
          onSave={async (displayName) => {
            await onChangeLocale(renaming.locale, { displayName });
            setRenaming(null);
            done.show(intl.formatMessage(doneMarkMessages.saved), namePlace(renaming.locale));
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
  error: unknown;
  onRetry: () => void;
}) {
  // Without an answer the change may have landed, so the title cannot say what is live.
  const isRefused = error instanceof DistributionRefusal;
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
        {error instanceof DistributionRefusal ? (
          error.message
        ) : (
          <FormattedMessage {...messages.unconfirmedDescription} />
        )}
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
  distributionName,
  delivery,
  locale,
  impact,
  renderExperimentLink,
  onClose,
  onConfirm,
}: {
  distributionName: string;
  delivery: LanguageDelivery;
  locale: string;
  impact: ReleaseLoad<DistributionImpact>;
  renderExperimentLink: (link: ExperimentLink) => ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const language = getLocaleLabel(locale);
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
              distribution: distributionName,
              language,
              count: live.publishedStrings ?? 0,
              release: delivery.live.sequence,
            }}
          />
        ) : (
          <FormattedMessage {...messages.disableNotLive} values={{ language }} />
        )
      }
      confirmDisabled={impact.isError || !impact.data}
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
      <AffectedExperiments impact={impact} renderExperimentLink={renderExperimentLink} />
    </ConfirmDialog>
  );
}

function DisplayNameDialog({
  distributionName,
  locale,
  onClose,
  onSave,
}: {
  distributionName: string;
  locale: DeliveryLocale;
  onClose: () => void;
  /** Closes the dialog. Null clears the name. */
  onSave: (displayName: string | null) => Promise<void>;
}) {
  const intl = useIntl();
  const [name, setName] = useState(locale.displayName ?? "");
  const [error, setError] = useState<unknown>(null);
  const save = useAction({
    onStart: () => setError(null),
    run: onSave,
    onFail: (_name, reason) => setError(reason),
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
        error ? (
          <FailureNotice
            title={intl.formatMessage(messages.saveFailed)}
            reason={error instanceof DistributionRefusal ? error.message : undefined}
          />
        ) : undefined
      }
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={save.isPending}
      onSubmit={() => save.start(name.trim() || null)}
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
