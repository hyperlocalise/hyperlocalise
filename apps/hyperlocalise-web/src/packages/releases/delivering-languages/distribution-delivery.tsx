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

import { type ReactElement, type ReactNode, useState } from "react";
import { ArrowsLeftRightIcon, PencilSimpleIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { RowMenuButton } from "@/components/ui/row-menu";
import { RowName } from "@/components/ui/row-name";
import { Language, LanguageFlag, LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch, SwitchValue } from "@/components/ui/switch";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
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
import {
  leftOutCount,
  type ReleaseReview,
} from "@/packages/releases/reviewing-releases/release-review";

import { distributionDeliveryMessages as messages } from "./distribution-delivery.messages";
import {
  requestsAffectedByTurningOff,
  type LanguageDelivery,
  type LocaleChange,
  type LocaleChangeResult,
} from "./language-delivery";

type DeliveryLocale = LanguageDelivery["locales"][number];
type NextLocale = ReleaseReview["locales"][number];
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
  next,
  canEdit,
  renderEditorLink,
  renderWithImpact,
  renderExperimentLink,
  mappingLink,
  onChangeLocale,
}: {
  distributionName: string;
  delivery: LanguageDelivery;
  /** What the next release brings to each language. Null when there can be none. */
  next: ReleaseLoad<Pick<ReleaseReview, "locales">> | null;
  canEdit: boolean;
  /** Opens the files in a language. Leave it out while the distribution has no files. */
  renderEditorLink?: (locale: string) => ReactElement;
  /** Loads which experiments read the distribution, when a language is about to go off. */
  renderWithImpact: (render: (impact: ReleaseLoad<DistributionImpact>) => ReactNode) => ReactNode;
  renderExperimentLink: (link: ExperimentLink) => ReactNode;
  /** The link to the page with the rules, without children. */
  mappingLink: ReactElement;
  /** Rejects with a `DistributionRefusal` when nothing changed. */
  onChangeLocale: (locale: string, change: LocaleChange) => Promise<LocaleChangeResult>;
}) {
  const intl = useIntl();
  const purgeFailure = useFailureNotice();
  const done = useDoneMark();
  /** What the last change means for apps, under the languages until the next change. */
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

  const table = useTableLayout("distribution-languages");
  const nextOf = (locale: DeliveryLocale) =>
    next?.data?.locales.find((item) => item.locale === locale.locale);
  /** A count of the next release, which arrives after the languages. */
  const nextCount = (locale: DeliveryLocale, count: (item: NextLocale) => ReactNode) => {
    const item = nextOf(locale);
    if (item) return count(item);
    return next?.isPending ? <Skeleton height={4} width={8} align="end" /> : null;
  };
  const waitingCount = (item: NextLocale) =>
    delivery.live ? item.added + item.updated + item.removed : item.publishedEntries;

  const columns: GroupedTableColumn<DeliveryLocale>[] = [
    {
      id: "language",
      label: intl.formatMessage(messages.columnLanguage),
      primary: true,
      sortValue: (locale) => getLocaleLabel(locale.locale),
      cell: (locale) => (
        <RowName
          name={<Language locale={locale.locale} />}
          fullName={getLocaleLabel(locale.locale)}
          detail={locale.displayName}
          mark={
            done.markAt(namePlace(locale.locale)) ??
            (!locale.isInNextRelease ? (
              <Badge intent="warning" appearance="muted">
                <FormattedMessage {...messages.dropped} />
              </Badge>
            ) : delivery.live && !locale.isInLiveRelease ? (
              <Badge intent="info" appearance="muted">
                <FormattedMessage {...messages.nextRelease} />
              </Badge>
            ) : null)
          }
        />
      ),
    },
    {
      id: "also-used-for",
      label: intl.formatMessage(messages.columnAlsoUsedFor),
      width: "compact",
      minRem: 7.5,
      cell: ({ locale }) => {
        const aliases = delivery.mappings
          .filter(({ target }) => target === locale)
          .map(({ alias }) => alias);
        return aliases.length > 0 ? <LanguageList collapses locales={aliases} /> : null;
      },
    },
    {
      id: "live-strings",
      label: intl.formatMessage(messages.columnStrings),
      numeric: true,
      width: "narrow",
      sortValue: ({ publishedStrings }) => publishedStrings,
      cell: ({ publishedStrings }) =>
        publishedStrings === null ? null : intl.formatNumber(publishedStrings),
    },
    ...(next === null
      ? []
      : ([
          {
            id: "waiting",
            label: intl.formatMessage(messages.columnWaiting),
            help: intl.formatMessage(
              delivery.live ? messages.waitingHelp : messages.waitingFirstHelp,
            ),
            numeric: true,
            width: "narrow",
            minRem: 6,
            cell: (locale) =>
              nextCount(locale, (item) => {
                const count = waitingCount(item);
                return (
                  <Text
                    tagName="span"
                    size="inherit"
                    weight={count > 0 ? "medium" : undefined}
                    tone={count > 0 ? "primary" : "subtle"}
                  >
                    {intl.formatNumber(count)}
                  </Text>
                );
              }),
          },
          {
            id: "not-approved",
            label: intl.formatMessage(messages.columnNotApproved),
            help: intl.formatMessage(messages.notApprovedHelp),
            numeric: true,
            width: "narrow",
            minRem: 7,
            cell: (locale) =>
              nextCount(locale, (item) => (
                <LeftOutCount item={item} editorLink={renderEditorLink?.(item.locale)} />
              )),
          },
        ] satisfies GroupedTableColumn<DeliveryLocale>[])),
    {
      id: "apps-can-load",
      label: intl.formatMessage(messages.columnAvailability),
      help: intl.formatMessage(messages.availabilityHelp),
      width: "medium",
      minRem: 9,
      cell: (locale) => {
        const language = getLocaleLabel(locale.locale);
        const isOn = isEnabled(locale);
        const isChanging = changing?.locale === locale.locale;
        return (
          <Row tagName="span" spacing="1u" alignY="center" constrainChildren={false} width="auto">
            {canEdit ? (
              <>
                <Switch
                  checked={isOn}
                  disabled={required.includes(locale) || availability.isPending}
                  aria-label={intl.formatMessage(messages.switchLabel, { language })}
                  aria-busy={isChanging}
                  onCheckedChange={(nextOn) =>
                    nextOn
                      ? availability.start({ locale: locale.locale, enabled: true })
                      : setTurningOff(locale.locale)
                  }
                />
                <Text tagName="span" size="inherit" aria-live="polite">
                  <FormattedMessage
                    {...(isChanging ? messages.updating : isOn ? messages.on : messages.off)}
                  />
                </Text>
                {required.includes(locale) ? (
                  <Text tagName="span" size="xsmall" tone="subtle">
                    <FormattedMessage {...messages.required} />
                  </Text>
                ) : null}
              </>
            ) : (
              <SwitchValue checked={isOn} />
            )}
            {done.markAt(locale.locale)}
          </Row>
        );
      },
    },
    ...(canEdit
      ? ([
          {
            id: "actions",
            label: intl.formatMessage(messages.columnActions),
            hideLabel: true,
            actions: true,
            width: "icon",
            align: "end",
            cell: () => <RowMenuButton />,
          },
        ] satisfies GroupedTableColumn<DeliveryLocale>[])
      : []),
  ];

  return (
    <Rows
      tagName="section"
      spacing="1.5u"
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
          <Title tagName="h2" typographyRole="section-title">
            <FormattedMessage {...messages.availabilityTitle} />
          </Title>
          <Badge intent="info" appearance="muted">
            <FormattedMessage
              {...messages.enabledCount}
              values={{ enabled: enabled.length, total: delivery.locales.length }}
            />
          </Badge>
        </Row>
        <Row spacing="0.5u" alignY="center" constrainChildren={false} width="auto">
          <TableColumnsMenu columns={columns} table={table} />
          <Button size="sm" variant="outline" render={mappingLink}>
            <ArrowsLeftRightIcon data-icon="inline-start" />
            <FormattedMessage {...messages.openMapping} />
          </Button>
        </Row>
      </Row>

      {purgeFailure.notice}
      {failed ? (
        <AvailabilityProblem
          change={failed.change}
          error={failed.error}
          onRetry={() => availability.start(failed.change)}
        />
      ) : last && canEdit ? (
        <Row spacing="1u" alignY="start" constrainChildren={false}>
          <WarningIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <Rows spacing="0">
            <Text size="small" weight="medium">
              <FormattedMessage
                {...messages.lastTitle}
                values={{ language: getLocaleLabel(last.locale) }}
              />
            </Text>
            <Text size="small">
              <FormattedMessage
                {...(needsRelease ? messages.lastLiveDescription : messages.lastDescription)}
                values={{ language: getLocaleLabel(last.locale) }}
              />
            </Text>
          </Rows>
        </Row>
      ) : null}

      <ListTable
        ariaLabel={intl.formatMessage(messages.availabilityTitle)}
        columns={columns}
        table={table}
        rows={delivery.locales}
        getRowId={({ locale }) => locale}
        rowMenu={(locale) => ({
          label: intl.formatMessage(messages.rowMenu, { language: getLocaleLabel(locale.locale) }),
          // A language on its way out keeps its name.
          items:
            canEdit && locale.isInNextRelease ? (
              <DropdownMenuItem onClick={() => setRenaming(locale)}>
                <PencilSimpleIcon />
                <FormattedMessage {...messages.nameTitle} />
              </DropdownMenuItem>
            ) : null,
        })}
      />
      {effect ? (
        <TypographyP size="small" role="status">
          <FormattedMessage {...effect.text} values={{ language: getLocaleLabel(effect.locale) }} />
        </TypographyP>
      ) : null}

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
    </Rows>
  );
}

/** Strings the next release leaves out of a language, with why. It opens them in the editor. */
function LeftOutCount({ item, editorLink }: { item: NextLocale; editorLink?: ReactElement }) {
  const intl = useIntl();
  const count = leftOutCount(item);
  if (count === 0) {
    return (
      <Text tagName="span" size="inherit" tone="subtle">
        {intl.formatNumber(0)}
      </Text>
    );
  }
  const missing = item.excluded.untranslated;
  const reasons = intl.formatList(
    [
      ...(count > missing
        ? [intl.formatMessage(messages.leftOutToApprove, { count: count - missing })]
        : []),
      ...(missing > 0 ? [intl.formatMessage(messages.leftOutToTranslate, { count: missing })] : []),
    ],
    { type: "unit" },
  );
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          editorLink ? (
            <Button
              variant="link"
              size="xs"
              render={editorLink}
              aria-label={intl.formatMessage(messages.openLeftOut, {
                count,
                language: getLocaleLabel(item.locale),
              })}
            />
          ) : (
            <Text tagName="span" size="inherit" weight="medium" tone="warn" />
          )
        }
      >
        {editorLink ? (
          <Text tagName="span" size="small" weight="medium" tone="warn">
            {intl.formatNumber(count)}
          </Text>
        ) : (
          intl.formatNumber(count)
        )}
      </TooltipTrigger>
      <TooltipContent>{reasons}</TooltipContent>
    </Tooltip>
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
