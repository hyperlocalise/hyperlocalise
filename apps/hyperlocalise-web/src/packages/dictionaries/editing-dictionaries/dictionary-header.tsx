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
import type { ReactElement, ReactNode } from "react";
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  ClockCounterClockwiseIcon,
  CopyIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  PencilSimpleIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Language } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LockedNote } from "@/components/ui/locked";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { dictionaryHeaderMessages as messages } from "./dictionary-header.messages";
import type { DictionaryLocaleCount } from "./dictionary-locale-picker";
import { DictionaryStatusMenu, type DictionaryStatus } from "./dictionary-status";

const HEADER_LOCALE_CHIPS = 4;

/** A dictionary's name, status and size, with what people can do to the whole dictionary. */
export function DictionaryHeader({
  dictionary,
  isLoading,
  loadError,
  backLink,
  status,
  localeCounts,
  locale,
  canWrite,
  saving,
  duplicating,
  deleting,
  done,
  failure,
  onLocaleChange,
  onStatusChange,
  onEditDetails,
  onDuplicate,
  onExport,
  onShowActivity,
  onDelete,
}: {
  /** Null while it loads, or when it can't be loaded. */
  dictionary: { name: string; description: string; wordCount: number } | null;
  isLoading: boolean;
  /** Why it couldn't be loaded. */
  loadError: string | null;
  /** An empty link to the list of dictionaries, which the header fills. */
  backLink: ReactElement;
  status: DictionaryStatus;
  /** Most words first. */
  localeCounts: readonly DictionaryLocaleCount[];
  /** The locale whose words are on show. */
  locale: string;
  canWrite: boolean;
  /** The status or the details are being saved. */
  saving: boolean;
  duplicating: boolean;
  deleting: boolean;
  /** The mark of `useDoneMark`, shown beside the status. */
  done?: ReactNode;
  /** The `notice` of `useFailureNotice`, shown under the name. */
  failure?: ReactNode;
  onLocaleChange: (locale: string) => void;
  onStatusChange: (status: DictionaryStatus) => void;
  onEditDetails: () => void;
  onDuplicate: () => void;
  onExport: () => void;
  onShowActivity: () => void;
  onDelete: () => void;
}) {
  const intl = useIntl();
  const canEdit = canWrite && status !== "archived";
  const headerLocales = localeCounts.slice(0, HEADER_LOCALE_CHIPS);
  const hiddenLocales = localeCounts.length - headerLocales.length;

  return (
    <Rows tagName="section" spacing="1.5u">
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.backToDictionaries} />,
          link: backLink,
        }}
        title={
          dictionary?.name ??
          (isLoading ? (
            <>
              <VisuallyHidden>{intl.formatMessage(messages.backToDictionaries)}</VisuallyHidden>
              <Skeleton height={8} width={64} />
            </>
          ) : (
            intl.formatMessage(messages.backToDictionaries)
          ))
        }
        badge={
          dictionary ? (
            <Row spacing="1u" alignY="center" width="auto" constrainChildren={false}>
              <DictionaryStatusMenu
                status={status}
                canChange={canWrite}
                pending={saving}
                onChange={onStatusChange}
              />
              {done}
            </Row>
          ) : null
        }
        description={dictionary?.description || intl.formatMessage(messages.descriptionFallback)}
        actions={
          dictionary ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={intl.formatMessage(messages.moreActions)}
                  />
                }
              >
                <DotsThreeIcon weight="bold" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" minWidth="xs">
                <DropdownMenuGroup>
                  {canEdit ? (
                    <DropdownMenuItem onClick={onEditDetails}>
                      <PencilSimpleIcon />
                      <FormattedMessage {...messages.editDetails} />
                    </DropdownMenuItem>
                  ) : null}
                  {canWrite ? (
                    <DropdownMenuItem disabled={duplicating} onClick={onDuplicate}>
                      <CopyIcon />
                      <FormattedMessage {...messages.duplicate} />
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem onClick={onExport}>
                    <DownloadSimpleIcon />
                    <FormattedMessage {...messages.exportAll} />
                  </DropdownMenuItem>
                  {canWrite ? (
                    <DropdownMenuItem onClick={onShowActivity}>
                      <ClockCounterClockwiseIcon />
                      <FormattedMessage {...messages.activity} />
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuGroup>
                {canWrite ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuItem
                        disabled={saving}
                        onClick={() =>
                          onStatusChange(status === "archived" ? "active" : "archived")
                        }
                      >
                        {status === "archived" ? <ArrowCounterClockwiseIcon /> : <ArchiveIcon />}
                        <FormattedMessage
                          {...(status === "archived" ? messages.restore : messages.archive)}
                        />
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={onDelete}
                        disabled={deleting}
                      >
                        <TrashIcon />
                        <FormattedMessage {...messages.deleteDictionary} />
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null
        }
      />
      {dictionary && !canWrite && status !== "archived" ? (
        <LockedNote kind="viewOnly">
          <FormattedMessage {...messages.viewOnly} />
        </LockedNote>
      ) : null}
      {failure}
      {loadError ? (
        <TypographyP tone="critical" size="small">
          {loadError}
        </TypographyP>
      ) : null}
      {dictionary ? (
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Text tagName="span" size="xsmall" tone="subtle">
            {intl.formatMessage(messages.headerWordCount, { count: dictionary.wordCount })}
            {" · "}
            {intl.formatMessage(messages.headerLocaleCount, { count: localeCounts.length })}
          </Text>
          {headerLocales.map((entry) => (
            <Badge
              key={entry.locale}
              render={
                <button
                  type="button"
                  onClick={() => onLocaleChange(entry.locale)}
                  aria-pressed={entry.locale === locale}
                />
              }
              font="mono"
              variant="outline"
              intent={entry.locale === locale ? "primary" : undefined}
              appearance={entry.locale === locale ? "muted" : undefined}
            >
              <Language locale={entry.locale} show="code" /> {intl.formatNumber(entry.count)}
            </Badge>
          ))}
          {hiddenLocales > 0 ? (
            <Text tagName="span" size="xsmall" tone="subtle">
              <FormattedMessage {...messages.moreLocales} values={{ count: hiddenLocales }} />
            </Text>
          ) : null}
        </Row>
      ) : null}
    </Rows>
  );
}
