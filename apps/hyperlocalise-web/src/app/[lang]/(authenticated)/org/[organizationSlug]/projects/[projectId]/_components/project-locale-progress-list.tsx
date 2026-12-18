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
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import {
  CaretDownIcon,
  MagnifyingGlassIcon,
  SortAscendingIcon,
  SortDescendingIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, FormattedNumber, useIntl } from "react-intl";

import type { ProjectLocaleProgressRow } from "@/api/routes/project/project.schema";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TypographyP } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { getLocaleFlagEmoji } from "@/lib/i18n/locales";
import { localeBadgeCode } from "@/lib/projects/locale-progress/project-locale-progress";
import { cn } from "@/lib/primitives/cn";

import { formatRelativeTimestamp } from "../../../_components/workspace-files-shared";
import { projectLocaleProgressListMessages as messages } from "./project-locale-progress-list.messages";
import {
  buildLocaleEditorHref,
  filterAndSortLocaleProgress,
  localeProgressCounts,
  localeProgressPercents,
  remainingLocaleWork,
  type LocaleProgressSort,
  type LocaleProgressUnit,
} from "./project-locale-progress-list-model";

export type ProjectLocaleProgressListProps = {
  locales: readonly ProjectLocaleProgressRow[];
  /** Target locale count from project metadata, used for skeleton rows while progress loads. */
  expectedLocaleCount?: number;
  isLoading?: boolean;
  isError?: boolean;
  settingsHref: string;
  stringsHref?: string | null;
  /** Rendered in an expanded row that still has untranslated work. */
  renderAgentAction?: (row: ProjectLocaleProgressRow) => ReactNode;
};

function LocaleBadge({ locale }: { locale: string }) {
  const flag = getLocaleFlagEmoji(locale);
  if (flag) {
    return (
      <span
        aria-hidden
        className="inline-flex h-6 w-7 shrink-0 items-center justify-center text-base leading-none"
      >
        {flag}
      </span>
    );
  }

  return (
    <span className="inline-flex h-6 min-w-7 shrink-0 items-center justify-center rounded-md bg-muted px-1.5 font-mono text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
      {localeBadgeCode(locale)}
    </span>
  );
}

const TRANSLATED_TONE_CLASS = "bg-[var(--ds-blue-700)]";
const APPROVED_TONE_CLASS = "bg-[var(--ds-green-700)]";
const TRANSLATED_TEXT_CLASS = "text-[var(--ds-blue-900)]";
const APPROVED_TEXT_CLASS = "text-[var(--ds-green-900)]";

function LocaleProgressBar({
  translated,
  approved,
  label,
}: {
  translated: number;
  approved: number;
  label: string;
}) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={translated}
      className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted"
    >
      <div
        className={cn("absolute inset-y-0 start-0 transition-[width]", TRANSLATED_TONE_CLASS)}
        style={{ width: `${translated}%` }}
      />
      <div
        className={cn("absolute inset-y-0 start-0 transition-[width]", APPROVED_TONE_CLASS)}
        style={{ width: `${Math.min(approved, translated)}%` }}
      />
    </div>
  );
}

function ProgressDetailRow({
  label,
  tone,
  todo,
  done,
  percent,
}: {
  label: string;
  tone: "translated" | "approved";
  todo: number;
  done: number;
  percent: number;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_3.5rem] items-center gap-2 text-sm">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            tone === "translated" ? TRANSLATED_TONE_CLASS : APPROVED_TONE_CLASS,
          )}
          aria-hidden
        />
        <span className="truncate text-foreground">{label}</span>
      </div>
      <span className="text-end font-mono text-[13px] tabular-nums text-muted-foreground">
        {todo}
      </span>
      <span className="text-end font-mono text-[13px] tabular-nums text-foreground">{done}</span>
      <span className="text-end font-mono text-[13px] tabular-nums text-muted-foreground">
        <FormattedNumber value={percent / 100} style="percent" maximumFractionDigits={2} />
      </span>
    </div>
  );
}

function LocaleProgressDetails({
  row,
  unit,
  onUnitChange,
  stringsHref,
  renderAgentAction,
}: {
  row: ProjectLocaleProgressRow;
  unit: LocaleProgressUnit;
  onUnitChange: (unit: LocaleProgressUnit) => void;
  stringsHref: string | null | undefined;
  renderAgentAction: ProjectLocaleProgressListProps["renderAgentAction"];
}) {
  const intl = useIntl();
  const counts = localeProgressCounts(row, unit);
  const percents = localeProgressPercents(row, unit);
  const translatedTodo = Math.max(0, counts.total - counts.translated);
  const approvedTodo = Math.max(0, counts.total - counts.approved);
  const lastActivity = row.lastActivityAt
    ? intl.formatMessage(messages.lastActivity, {
        when: formatRelativeTimestamp(row.lastActivityAt),
      })
    : intl.formatMessage(messages.lastActivityNever);
  const translateHref = stringsHref
    ? buildLocaleEditorHref({
        stringsHref,
        locale: row.locale,
        queueFilter: "untranslated",
      })
    : null;
  const proofreadHref = stringsHref
    ? buildLocaleEditorHref({
        stringsHref,
        locale: row.locale,
        queueFilter: "needs_review",
      })
    : null;
  const agentAction =
    renderAgentAction && remainingLocaleWork(row) > 0 ? renderAgentAction(row) : null;

  return (
    <Rows spacing="2u">
      <Tabs
        value={unit}
        onValueChange={(value) => {
          if (value === "words" || value === "phrases") {
            onUnitChange(value);
          }
        }}
      >
        <TabsList variant="line">
          <TabsTrigger value="words">
            <FormattedMessage {...messages.wordsTab} />
          </TabsTrigger>
          <TabsTrigger value="phrases">
            <FormattedMessage {...messages.stringsTab} />
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <TypographyP size="small" tone="subtle">
        {unit === "phrases" ? (
          <FormattedMessage {...messages.totalStrings} values={{ count: counts.total }} />
        ) : (
          <FormattedMessage {...messages.totalWords} values={{ count: counts.total }} />
        )}
      </TypographyP>

      <Rows spacing="1u">
        <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_3.5rem] gap-2 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
          <span />
          <span className="text-end">
            <FormattedMessage {...messages.todo} />
          </span>
          <span className="text-end">
            <FormattedMessage {...messages.done} />
          </span>
          <span />
        </div>
        <ProgressDetailRow
          label={intl.formatMessage(messages.translated)}
          tone="translated"
          todo={translatedTodo}
          done={counts.translated}
          percent={percents.translation}
        />
        <ProgressDetailRow
          label={intl.formatMessage(messages.approved)}
          tone="approved"
          todo={approvedTodo}
          done={counts.approved}
          percent={percents.approval}
        />
      </Rows>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">{lastActivity}</span>
        {(translateHref && proofreadHref) || agentAction ? (
          <div className="flex flex-wrap items-center gap-2">
            {translateHref && proofreadHref ? (
              <>
                <Button
                  nativeButton={false}
                  render={<Link href={translateHref} />}
                  size="sm"
                  variant="outline"
                >
                  <FormattedMessage {...messages.translate} />
                </Button>
                <Button
                  nativeButton={false}
                  render={<Link href={proofreadHref} />}
                  size="sm"
                  variant="outline"
                >
                  <FormattedMessage {...messages.proofread} />
                </Button>
              </>
            ) : null}
            {agentAction}
          </div>
        ) : null}
      </div>
    </Rows>
  );
}

function LocaleProgressItem({
  row,
  stringsHref,
  renderAgentAction,
}: {
  row: ProjectLocaleProgressRow;
  stringsHref: string | null | undefined;
  renderAgentAction: ProjectLocaleProgressListProps["renderAgentAction"];
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [unit, setUnit] = useState<LocaleProgressUnit>("words");
  const localeLabel = formatLocaleDisplayName(intl, row.locale);
  const remaining = remainingLocaleWork(row);
  const remainingMessage =
    row.words.total > 0 || row.phrases.total === 0
      ? messages.remainingWords
      : messages.remainingStrings;

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="border-t border-border/50 first:border-t-0"
    >
      <CollapsibleTrigger
        className={cn(
          "flex h-10 w-full min-w-0 cursor-pointer items-center gap-3 px-3 text-start outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
          open && "bg-muted/40",
        )}
        aria-label={intl.formatMessage(open ? messages.collapse : messages.expand, {
          locale: localeLabel,
        })}
      >
        <LocaleBadge locale={row.locale} />
        <span className="w-40 shrink-0 truncate text-sm text-foreground">{localeLabel}</span>
        <div className="hidden min-w-0 flex-1 sm:block">
          <LocaleProgressBar
            translated={row.translationProgress}
            approved={row.approvalProgress}
            label={intl.formatMessage(messages.progressLabel, {
              locale: localeLabel,
            })}
          />
        </div>
        {/* Fixed width so every row's bar ends at the same point; fits "99.99% · 99.99%". */}
        <span className="ms-auto shrink-0 font-mono text-xs whitespace-nowrap tabular-nums text-muted-foreground sm:ms-0 sm:w-28 sm:text-end">
          <span className={cn(row.translationProgress > 0 && TRANSLATED_TEXT_CLASS)}>
            <FormattedMessage
              {...messages.translationPercent}
              values={{ percent: row.translationProgress }}
            />
          </span>
          <span aria-hidden> · </span>
          <span className={cn(row.approvalProgress > 0 && APPROVED_TEXT_CLASS)}>
            <FormattedMessage
              {...messages.approvalPercent}
              values={{ percent: row.approvalProgress }}
            />
          </span>
        </span>
        <span className="hidden w-20 shrink-0 text-end font-mono text-xs tabular-nums text-muted-foreground sm:block">
          <FormattedMessage {...remainingMessage} values={{ count: remaining }} />
        </span>
        <CaretDownIcon
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-quint",
            open && "rotate-180",
          )}
        />
      </CollapsibleTrigger>
      {/* Transitions, not keyframes, so a second click mid-open reverses from where it is. */}
      <CollapsibleContent
        className={cn(
          "h-(--collapsible-panel-height) overflow-hidden",
          "[transition:height_200ms_var(--ease-out-quint),opacity_var(--duration-enter)_var(--ease-out-quint)]",
          "data-starting-style:h-0 data-starting-style:opacity-0",
          "data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-exit",
          "motion-reduce:[transition:opacity_var(--duration-enter)_var(--ease-out-quint)]",
        )}
      >
        <div className="border-t border-border/50 bg-muted/20 px-4 py-3">
          <LocaleProgressDetails
            row={row}
            unit={unit}
            onUnitChange={setUnit}
            stringsHref={stringsHref}
            renderAgentAction={renderAgentAction}
          />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function ProjectLocaleProgressList({
  locales,
  expectedLocaleCount,
  isLoading = false,
  isError = false,
  settingsHref,
  stringsHref,
  renderAgentAction,
}: ProjectLocaleProgressListProps) {
  const intl = useIntl();
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [sort, setSort] = useState<LocaleProgressSort>("az");
  const localeCount =
    isLoading && expectedLocaleCount !== undefined ? expectedLocaleCount : locales.length;

  const visibleLocales = useMemo(
    () =>
      filterAndSortLocaleProgress(locales, {
        query,
        sort,
        getLabel: (locale) => formatLocaleDisplayName(intl, locale),
      }),
    [intl, locales, query, sort],
  );

  const hasLocales = !isLoading && !isError && locales.length > 0;
  const searchVisible = searchOpen || query !== "";
  const sortLabel = intl.formatMessage(sort === "az" ? messages.sortAz : messages.sortZa);
  const searchLabel = intl.formatMessage(messages.searchPlaceholder);

  return (
    <Rows spacing="1.5u">
      <div className="flex h-7 items-center gap-2">
        <span className="text-sm font-medium text-foreground">
          <FormattedMessage {...messages.title} />
        </span>
        <span className="text-sm text-muted-foreground tabular-nums">{localeCount}</span>
        {hasLocales ? (
          <div className="ms-auto flex items-center gap-1.5">
            {searchVisible ? (
              <Input
                autoFocus={searchOpen && query === ""}
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
                onBlur={() => {
                  if (query === "") setSearchOpen(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setQuery("");
                    setSearchOpen(false);
                  }
                }}
                placeholder={searchLabel}
                aria-label={searchLabel}
                className={cn(
                  "h-7 w-56 rounded-full text-sm",
                  // Grows out of the 28px search icon it replaces. The -4px inset keeps the focus ring.
                  "[clip-path:inset(-4px_round_9999px)] [transition:clip-path_200ms_var(--ease-out-quint),opacity_var(--duration-enter)_var(--ease-out-quint),color_150ms,border-color_150ms]",
                  "starting:opacity-0 starting:[clip-path:inset(-4px_-4px_-4px_calc(100%-28px)_round_9999px)]",
                  "rtl:starting:[clip-path:inset(-4px_calc(100%-28px)_-4px_-4px_round_9999px)]",
                  "motion-reduce:[transition:opacity_var(--duration-enter)_var(--ease-out-quint)]",
                )}
              />
            ) : (
              <IconTool label={searchLabel}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={TOOL_CLASS}
                  aria-label={searchLabel}
                  onClick={() => setSearchOpen(true)}
                >
                  <MagnifyingGlassIcon />
                </Button>
              </IconTool>
            )}
            <IconTool label={sortLabel}>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={TOOL_CLASS}
                aria-label={sortLabel}
                onClick={() => setSort((current) => (current === "az" ? "za" : "az"))}
              >
                {sort === "az" ? <SortAscendingIcon /> : <SortDescendingIcon />}
              </Button>
            </IconTool>
          </div>
        ) : null}
      </div>

      {isLoading ? (
        <div className="overflow-hidden rounded-xl border">
          {Array.from({ length: localeCount }, (_, index) => (
            <div
              key={index}
              className="flex h-10 items-center border-t border-border/50 px-3 first:border-t-0"
            >
              <Skeleton className="h-3 w-full" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <Box paddingTop="1u">
          <TypographyP wrapStyle="pretty" size="small" tone="subtle">
            <FormattedMessage {...messages.loadError} />
          </TypographyP>
        </Box>
      ) : locales.length === 0 ? (
        <Box paddingTop="1u">
          <Rows spacing="1u">
            <TypographyP weight="medium" tone="content">
              <FormattedMessage {...messages.emptyTitle} />
            </TypographyP>
            <TypographyP wrapStyle="pretty" size="small" tone="subtle">
              <FormattedMessage {...messages.emptyDescription} />
            </TypographyP>
            <Link href={settingsHref} className="text-sm font-medium text-primary hover:underline">
              <FormattedMessage {...messages.viewSettings} />
            </Link>
          </Rows>
        </Box>
      ) : visibleLocales.length === 0 ? (
        <TypographyP wrapStyle="pretty" size="small" tone="subtle">
          <FormattedMessage {...messages.noSearchResults} values={{ query }} />
        </TypographyP>
      ) : (
        // Fades in over the skeleton swap; opacity only.
        <div className="overflow-hidden rounded-xl border bg-card fade-in-on-mount">
          {visibleLocales.map((row) => (
            <LocaleProgressItem
              key={row.locale}
              row={row}
              stringsHref={stringsHref}
              renderAgentAction={renderAgentAction}
            />
          ))}
        </div>
      )}
    </Rows>
  );
}

const TOOL_CLASS =
  "size-7 rounded-full border border-border text-muted-foreground hover:text-foreground";

function IconTool({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{children}</TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
