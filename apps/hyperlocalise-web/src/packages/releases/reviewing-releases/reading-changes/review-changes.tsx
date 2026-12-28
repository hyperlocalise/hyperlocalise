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

import { contentLang } from "@/lib/i18n/content-language";
import type { ReactElement, ReactNode } from "react";
import {
  ArrowSquareOutIcon,
  ArrowsClockwiseIcon,
  CircleDashedIcon,
  ClockIcon,
  FlaskIcon,
  UsersIcon,
  WarningIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, type MessageDescriptor, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { FileLabel } from "@/components/ui/file-label";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { NothingFound } from "@/components/ui/nothing-found";

import {
  EMPTY_REVIEW_FILTERS,
  emptiedLocales,
  groupReviewRows,
  isWhitespaceOnlyChange,
  type ReleaseReview,
  type ReleaseReviewChange,
  type ReleaseReviewExclusion,
  type ReviewFilters,
  type ReviewedString,
} from "../release-review";
import { releaseReviewDialogMessages } from "../release-review-dialog.messages";

const CHANGE_BADGES = {
  added: { message: releaseReviewDialogMessages.badgeAdded, intent: "success" },
  updated: { message: releaseReviewDialogMessages.badgeUpdated, intent: "info" },
  removed: { message: releaseReviewDialogMessages.badgeRemoved, intent: "destructive" },
} as const satisfies Record<
  ReleaseReviewChange["change"],
  { message: MessageDescriptor; intent: "success" | "info" | "destructive" }
>;

const REMOVAL_REASON_MESSAGES = {
  lost_approval: releaseReviewDialogMessages.reasonLostApproval,
  key_removed: releaseReviewDialogMessages.reasonKeyRemoved,
  file_removed: releaseReviewDialogMessages.reasonFileRemoved,
  locale_removed: releaseReviewDialogMessages.reasonLocaleRemoved,
} as const satisfies Record<NonNullable<ReleaseReviewChange["removalReason"]>, MessageDescriptor>;

/** Amber needs a translator or approver, blue waits for reviewers, as in `DeliveryNeeds`. */
const EXCLUSION_REASONS = {
  untranslated: {
    message: releaseReviewDialogMessages.reasonUntranslated,
    intent: "neutral",
    Icon: CircleDashedIcon,
  },
  not_approved: {
    message: releaseReviewDialogMessages.reasonNotApproved,
    intent: "warning",
    Icon: ClockIcon,
  },
  waiting_for_reviews: {
    message: releaseReviewDialogMessages.reasonWaitingForReviews,
    intent: "info",
    Icon: UsersIcon,
  },
  source_outdated: {
    message: releaseReviewDialogMessages.reasonSourceOutdated,
    intent: "warning",
    Icon: ArrowsClockwiseIcon,
  },
} as const satisfies Record<
  ReleaseReviewExclusion["reason"],
  { message: MessageDescriptor; intent: "neutral" | "info" | "warning"; Icon: Icon }
>;

const BLOCKER_MESSAGES = {
  no_selection: releaseReviewDialogMessages.blockedNoSelection,
  no_changes: releaseReviewDialogMessages.blockedNoChanges,
  empty_release: releaseReviewDialogMessages.blockedEmpty,
  no_enabled_locales: releaseReviewDialogMessages.blockedNoEnabledLocales,
  mapping_target_removed: releaseReviewDialogMessages.blockedMappingTarget,
} as const satisfies Record<ReleaseReview["blockers"][number], MessageDescriptor>;

/** What the release would change, and what stands in its way. */
export function ReviewBody({
  review,
  filters,
  renderEditorLink,
  acknowledged,
  onAcknowledgedChange,
  onFiltersChange,
}: {
  review: ReleaseReview;
  filters: ReviewFilters;
  renderEditorLink: (place: ReviewedString) => ReactElement;
  acknowledged: boolean;
  onAcknowledgedChange: (checked: boolean) => void;
  onFiltersChange: (filters: ReviewFilters) => void;
}) {
  const hasOtherFilters =
    filters.locale !== EMPTY_REVIEW_FILTERS.locale ||
    filters.change !== EMPTY_REVIEW_FILTERS.change;
  const intl = useIntl();
  const emptied = emptiedLocales(review);
  const lostLocales = review.locales
    .filter((locale) => locale.removedFromRelease || locale.emptied)
    .map((locale) => locale.locale);
  const emptyNotEmptied = review.locales
    .filter((locale) => locale.empty && !locale.emptied)
    .map((locale) => locale.locale);
  const groups = groupReviewRows(review, filters);
  const listFormat = (values: string[]) => intl.formatList(values, { type: "conjunction" });
  return (
    <>
      {review.blockers.length > 0 ? (
        <Alert announce="static" intent="neutral">
          <AlertTitle>
            <FormattedMessage {...releaseReviewDialogMessages.blockedTitle} />
          </AlertTitle>
          <AlertDescription>
            {review.blockers.map((blocker) => (
              <Text size="inherit" key={blocker}>
                <FormattedMessage {...BLOCKER_MESSAGES[blocker]} />
              </Text>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}

      {emptied.length > 0 && review.blockers.length === 0 ? (
        <Alert announce="static" intent="destructive">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage
              {...releaseReviewDialogMessages.emptiedTitle}
              values={{ locales: listFormat(emptied) }}
            />
          </AlertTitle>
          <AlertDescription spacing="1u">
            <FormattedMessage {...releaseReviewDialogMessages.emptiedDescription} />
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={acknowledged}
                onCheckedChange={(checked) => onAcknowledgedChange(checked === true)}
              />
              <FormattedMessage {...releaseReviewDialogMessages.emptiedAcknowledge} />
            </label>
          </AlertDescription>
        </Alert>
      ) : null}

      {emptyNotEmptied.length > 0 && review.blockers.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage
            {...releaseReviewDialogMessages.emptyLocalesNote}
            values={{ locales: listFormat(emptyNotEmptied) }}
          />
        </TypographyP>
      ) : null}

      {review.experiments.length > 0 ? (
        <Alert announce="static" intent="warning">
          <FlaskIcon />
          <AlertTitle>
            <FormattedMessage {...releaseReviewDialogMessages.experimentsTitle} />
          </AlertTitle>
          <AlertDescription spacing="0.5u">
            <FormattedMessage
              {...releaseReviewDialogMessages.experimentsDescription}
              values={{
                variants: listFormat(
                  review.experiments.map((experiment) =>
                    intl.formatMessage(releaseReviewDialogMessages.experimentVariant, {
                      experiment: experiment.name,
                      variant: experiment.variantKey,
                    }),
                  ),
                ),
              }}
            />
            {lostLocales.length > 0 ? (
              <Text tagName="span" size="inherit">
                <FormattedMessage
                  {...releaseReviewDialogMessages.experimentsLosingLocales}
                  values={{ locales: listFormat(lostLocales) }}
                />
              </Text>
            ) : null}
            {review.baseline && review.baseline.format !== review.format ? (
              <Text tagName="span" size="inherit">
                <FormattedMessage {...releaseReviewDialogMessages.experimentsFormatChange} />
              </Text>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {(filters.change === "excluded" ? review.exclusionsTruncated : review.changesTruncated) ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage
            {...releaseReviewDialogMessages.truncated}
            values={{
              count:
                filters.change === "excluded" ? review.exclusions.length : review.changes.length,
            }}
          />
        </TypographyP>
      ) : null}

      {groups.length === 0 ? (
        filters.query.trim() || hasOtherFilters ? (
          <NothingFound
            things="changes"
            size="compact"
            frame="dashed"
            query={filters.query}
            isFiltered={hasOtherFilters}
            onClearSearch={() => onFiltersChange({ ...filters, query: "" })}
            onClearFilters={() =>
              onFiltersChange({ ...EMPTY_REVIEW_FILTERS, query: filters.query })
            }
          />
        ) : (
          <Empty size="compact" frame="dashed">
            <EmptyHeader>
              <EmptyDescription>
                <FormattedMessage {...releaseReviewDialogMessages.noChanges} />
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )
      ) : (
        groups.map((group) => (
          <Rows
            tagName="section"
            key={group.exportPath}
            spacing="1u"
            aria-label={group.sourcePath ?? group.exportPath}
          >
            <Title tagName="h3" typographyRole="group-title">
              <FileLabel path={group.sourcePath ?? group.exportPath}>
                {group.sourcePath === null ? (
                  <Badge variant="outline">
                    <FormattedMessage {...releaseReviewDialogMessages.fileRemoved} />
                  </Badge>
                ) : null}
              </FileLabel>
            </Title>
            <List variant="divided" frame="outline">
              {group.rows.map((row) => {
                const editorLink = (locale: string, keyId: string | null) =>
                  group.sourcePath
                    ? renderEditorLink({ sourcePath: group.sourcePath, locale, keyId })
                    : null;
                return row.kind === "change" ? (
                  <ChangeRow
                    key={row.id}
                    change={row.change}
                    editorLink={editorLink(row.change.locale, row.change.keyId)}
                  />
                ) : (
                  <ExclusionRow
                    key={row.id}
                    exclusion={row.exclusion}
                    editorLink={editorLink(row.exclusion.locale, row.exclusion.keyId)}
                  />
                );
              })}
            </List>
          </Rows>
        ))
      )}
    </>
  );
}

function RowHeader({
  keyName,
  locale,
  editorLink,
  children,
}: {
  keyName: string;
  locale: string;
  editorLink: ReactElement | null;
  children: ReactNode;
}) {
  const intl = useIntl();
  return (
    <Row spacing="1u" alignY="start">
      <Box flexSize="grow" minWidth="0">
        <Row
          spacing="1u"
          spacingY="0.5u"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
          minWidth="0"
        >
          <Text tagName="span" minWidth="0" font="mono" size="xsmall" breakBehavior="anywhere">
            {keyName}
          </Text>
          <Badge variant="outline">
            <Language locale={locale} show="code" />
          </Badge>
          {children}
        </Row>
      </Box>
      {editorLink ? (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={intl.formatMessage(releaseReviewDialogMessages.openInEditor, {
            key: keyName,
          })}
          render={editorLink}
        >
          <ArrowSquareOutIcon />
        </Button>
      ) : null}
    </Row>
  );
}

function ValueCell({
  label,
  value,
  locale,
}: {
  label: MessageDescriptor;
  value: string | null;
  locale: string;
}) {
  return (
    <Rows spacing="0.5u" minWidth="0">
      <Text tagName="span" size="xsmall" tone="subtle">
        <FormattedMessage {...label} />
      </Text>
      {value === null ? (
        <Text tagName="span" size="xsmall" fontStyle="italic" tone="subtle">
          <FormattedMessage {...releaseReviewDialogMessages.emptyValue} />
        </Text>
      ) : (
        // dir="auto" keeps right-to-left copy readable; pre-wrap shows the copy's own spaces.
        <Box
          tagName="span"
          borderRadius="standard"
          background="faint"
          paddingX="1u"
          paddingY="0.5u"
        >
          <Text
            tagName="span"
            display="block"
            dir="auto"
            lang={contentLang(locale)}
            size="small"
            breakBehavior="word"
            preserveWhitespace
          >
            {value}
          </Text>
        </Box>
      )}
    </Rows>
  );
}

function ChangeRow({
  change,
  editorLink,
}: {
  change: ReleaseReviewChange;
  editorLink: ReactElement | null;
}) {
  const badge = CHANGE_BADGES[change.change];
  return (
    <ListItem>
      <Rows spacing="1u">
        <RowHeader keyName={change.key} locale={change.locale} editorLink={editorLink}>
          <Badge intent={badge.intent} appearance="muted">
            <FormattedMessage {...badge.message} />
          </Badge>
          {change.removalReason ? (
            <Badge
              intent={change.removalReason === "lost_approval" ? "warning" : "neutral"}
              appearance="muted"
            >
              <FormattedMessage {...REMOVAL_REASON_MESSAGES[change.removalReason]} />
              {change.exclusionReason ? (
                <>
                  {" · "}
                  <FormattedMessage {...EXCLUSION_REASONS[change.exclusionReason].message} />
                </>
              ) : null}
            </Badge>
          ) : null}
          {isWhitespaceOnlyChange(change) ? (
            <Badge variant="outline">
              <FormattedMessage {...releaseReviewDialogMessages.whitespaceOnly} />
            </Badge>
          ) : null}
        </RowHeader>
        <Grid columns={{ base: 1, medium: 2 }} spacing="1u">
          <ValueCell
            label={releaseReviewDialogMessages.columnLive}
            value={change.before}
            locale={change.locale}
          />
          <ValueCell
            label={releaseReviewDialogMessages.columnProposed}
            value={change.after}
            locale={change.locale}
          />
        </Grid>
      </Rows>
    </ListItem>
  );
}

function ExclusionRow({
  exclusion,
  editorLink,
}: {
  exclusion: ReleaseReviewExclusion;
  editorLink: ReactElement | null;
}) {
  const { message, intent, Icon: ReasonIcon } = EXCLUSION_REASONS[exclusion.reason];
  return (
    <ListItem>
      <Rows spacing="1u">
        <RowHeader keyName={exclusion.key} locale={exclusion.locale} editorLink={editorLink}>
          <Badge intent={intent} appearance="muted" multiline>
            <ReasonIcon aria-hidden />
            <FormattedMessage {...message} />
          </Badge>
        </RowHeader>
      </Rows>
    </ListItem>
  );
}
