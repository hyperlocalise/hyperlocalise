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
import { StatusDot, type StatusDotTone } from "@/components/ui/status-dot";
import { CaretDownIcon, CheckCircleIcon, InfoIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import { dictionaryStatusMessages } from "./dictionary-status.messages";

export type DictionaryStatus = "active" | "draft" | "archived";

const STATUSES: DictionaryStatus[] = ["active", "draft", "archived"];

const DOT_TONE: Record<DictionaryStatus, StatusDotTone> = {
  active: "success",
  draft: "primary",
  archived: "neutral",
};

export function dictionaryStatusLabel(status: DictionaryStatus, intl: IntlShape): string {
  return intl.formatMessage(dictionaryStatusMessages[status]);
}

function statusDescription(status: DictionaryStatus, intl: IntlShape): string {
  return intl.formatMessage(
    status === "active"
      ? dictionaryStatusMessages.activeDescription
      : status === "draft"
        ? dictionaryStatusMessages.draftDescription
        : dictionaryStatusMessages.archivedDescription,
  );
}

function DictionaryStatusDot({ status }: { status: DictionaryStatus }) {
  return <StatusDot tone={DOT_TONE[status]} size="small" />;
}

/** The status badge in the dictionaries list. Draft and Archived explain themselves on hover. */
export function DictionaryStatusBadge({ status }: { status: DictionaryStatus }) {
  const intl = useIntl();
  const badge = (
    <Badge intent={status === "active" ? "success" : "neutral"} appearance="muted">
      <DictionaryStatusDot status={status} />
      {dictionaryStatusLabel(status, intl)}
      {status === "active" ? null : <InfoIcon aria-hidden className="size-3" />}
    </Badge>
  );
  if (status === "active") {
    return badge;
  }
  return (
    <Tooltip>
      <TooltipTrigger render={<Box tagName="span" display="inline-flex" />}>{badge}</TooltipTrigger>
      <TooltipContent>
        <Rows spacing="0">
          <Text weight="semibold" size="inherit">
            {dictionaryStatusLabel(status, intl)}
          </Text>
          <Text size="inherit">
            {intl.formatMessage(
              status === "draft"
                ? dictionaryStatusMessages.draftTooltip
                : dictionaryStatusMessages.archivedTooltip,
            )}
          </Text>
        </Rows>
      </TooltipContent>
    </Tooltip>
  );
}

/** The status next to a dictionary's title. People who can edit it change it from here. */
export function DictionaryStatusMenu({
  status,
  canChange,
  pending,
  onChange,
}: {
  status: DictionaryStatus;
  canChange: boolean;
  pending?: boolean;
  onChange: (status: DictionaryStatus) => void;
}) {
  const intl = useIntl();
  const label = dictionaryStatusLabel(status, intl);
  const badgeClass = cn(
    "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-semibold",
    status === "active" ? "bg-success-muted text-success" : "bg-secondary text-foreground",
  );

  if (!canChange) {
    return (
      <span className={badgeClass}>
        <DictionaryStatusDot status={status} />
        {label}
      </span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={pending}
        render={
          <Button
            type="button"
            variant="outline"
            size="compact"

            aria-label={intl.formatMessage(dictionaryStatusMessages.changeStatus, {
              status: label,
            })}
          />
        }
      >
        {pending ? <Spinner size="xs" /> : <DictionaryStatusDot status={status} />}
        {label}
        <CaretDownIcon aria-hidden className="size-3" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" width="lg">
        {STATUSES.map((option) => (
          <DropdownMenuItem
            key={option}
            onClick={() => {
              if (option !== status) onChange(option);
            }}
            align="start"
          >
            <Box tagName="span" paddingTop="0.5u">
              <DictionaryStatusDot status={option} />
            </Box>
            <Box tagName="span" display="grid" minWidth="0" flexSize="grow" spacing="0.25u">
              <Text tagName="span" weight="semibold" size="inherit">
                {dictionaryStatusLabel(option, intl)}
              </Text>
              <Text tagName="span" size="xsmall" tone="subtle">
                {statusDescription(option, intl)}
              </Text>
            </Box>
            {option === status ? (
              <CheckCircleIcon
                aria-label={intl.formatMessage(dictionaryStatusMessages.current)}
                className="mt-0.5 size-4 text-primary"
              />
            ) : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Explains that a draft or archived dictionary is off, with the action that turns it on. */
export function DictionaryStatusBanner({
  status,
  projectNames,
  wordCount,
  canChange,
  pending,
  onActivate,
}: {
  status: DictionaryStatus;
  /** Null while the projects are not known. */
  projectNames: string[] | null;
  wordCount: number;
  canChange: boolean;
  pending?: boolean;
  onActivate: () => void;
}) {
  const intl = useIntl();
  if (status === "active") {
    return null;
  }
  const draft = status === "draft";
  return (
    <Alert intent="warning" appearance="muted">
      <WarningCircleIcon />
      <AlertTitle>
        <FormattedMessage
          {...(draft
            ? dictionaryStatusMessages.draftBannerTitle
            : dictionaryStatusMessages.archivedBannerTitle)}
        />
      </AlertTitle>
      {draft && projectNames === null ? null : (
        <AlertDescription>
          {draft
            ? projectNames && projectNames.length > 0
              ? intl.formatMessage(dictionaryStatusMessages.draftBannerProjects, {
                  projects: intl.formatList(projectNames, { type: "conjunction" }),
                  count: wordCount,
                })
              : intl.formatMessage(dictionaryStatusMessages.draftBannerNoProjects)
            : intl.formatMessage(dictionaryStatusMessages.archivedBannerDescription)}
        </AlertDescription>
      )}
      {canChange ? (
        <AlertAction>
          <Button type="button" size="sm" pending={pending} onClick={onActivate}>
            <FormattedMessage
              {...(draft ? dictionaryStatusMessages.activate : dictionaryStatusMessages.restore)}
            />
          </Button>
        </AlertAction>
      ) : null}
    </Alert>
  );
}
