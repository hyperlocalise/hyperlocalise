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
import { useSyncExternalStore, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { CaretDownIcon, CaretUpIcon, GearIcon, XIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  normalizeQaLocale,
  isQaCheckMustFix,
  qaCheckLevelForLocale,
  resolveQaPolicy,
} from "@/lib/qa/qa-policy";
import { createProjectQaReportClient } from "@/lib/qa/qa-report-client";
import type { TranslationQaCheckType } from "@/lib/qa/types";

import { qaFindingsTableMessages as messages } from "./qa-findings-table.messages";

export const QA_NEXT_KEY = "j";
export const QA_PREVIOUS_KEY = "k";

const PANEL_QUERY = "(min-width: 64rem)";

function subscribeToPanelQuery(onChange: () => void) {
  const query = window.matchMedia(PANEL_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Whether the details fit beside the list. */
export function useHasRoomForPanel() {
  return useSyncExternalStore(
    subscribeToPanelQuery,
    () => window.matchMedia(PANEL_QUERY).matches,
    () => true,
  );
}

type QaFindingPanelProps = {
  /** Each finding starts at the top of the panel. */
  findingId: string;
  title: string;
  icon: ReactNode;
  tone: "error" | "warning" | "settled";
  position: { index: number; count: number };
  /** False where the details slide over the page instead. */
  beside: boolean;
  /** Slides in when the pointer opened it. Later findings replace the content at once. */
  glides: boolean;
  onMove: (step: -1 | 1) => void;
  onClose: () => void;
  footer: ReactNode;
  /** The `notice` of `useFailureNotice`, shown under the actions. */
  failure?: ReactNode;
  children: ReactNode;
};

/**
 * One finding in full, beside the list, or in a sheet where there is no room. Beside the list it
 * slides in once; moving to another finding replaces the content at once, since people go through
 * dozens in a row.
 */
export function QaFindingPanel(props: QaFindingPanelProps) {
  const intl = useIntl();
  const { beside, onClose, title } = props;
  if (!beside) {
    return (
      <Sheet open side="bottom" onOpenChange={(open) => (open ? undefined : onClose())}>
        <SheetContent showCloseButton={false}>
          <SheetTitle visuallyHidden>{title}</SheetTitle>
          <PanelContent {...props} />
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Box
      tagName="aside"
      aria-label={intl.formatMessage(messages.detailsLabel)}
      position="sticky"
      entrance={props.glides ? "slide" : undefined}
      display="flex"
      flexDirection="column"
      minWidth="0"
      overflow="hidden"
      borderRadius="panel"
      border="standard"
      background="surface"
    >
      <PanelContent {...props} />
    </Box>
  );
}

function PanelContent({
  findingId,
  title,
  icon,
  tone,
  position,
  beside,
  onMove,
  onClose,
  footer,
  failure,
  children,
}: QaFindingPanelProps) {
  const intl = useIntl();
  const actions = (
    <Box paddingX="1.5u" paddingY="1u">
      <Rows spacing="1u">
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          {footer}
        </Row>
        {failure}
      </Rows>
    </Box>
  );
  return (
    <>
      <Box border="bottom" paddingX="1.5u" paddingY="1u">
        <Row spacing="1u" alignY="center">
          {icon}
          <Box flexSize="fill">
            <Text
              tagName="span"
              size="small"
              weight="medium"
              tone={tone === "error" ? "critical" : tone === "warning" ? "warn" : "content"}
            >
              {title}
            </Text>
          </Box>
          <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
            {intl.formatMessage(messages.position, {
              position: position.index + 1,
              count: position.count,
            })}
          </Text>
          <Box display="flex" flexSize="fixed">
            <PanelButton
              label={intl.formatMessage(messages.previousFinding)}
              keys={QA_PREVIOUS_KEY}
              disabled={position.index <= 0}
              onClick={() => onMove(-1)}
            >
              <CaretUpIcon />
            </PanelButton>
            <PanelButton
              label={intl.formatMessage(messages.nextFinding)}
              keys={QA_NEXT_KEY}
              disabled={position.index === position.count - 1}
              onClick={() => onMove(1)}
            >
              <CaretDownIcon />
            </PanelButton>
            <PanelButton label={intl.formatMessage(messages.closeDetails)} onClick={onClose}>
              <XIcon />
            </PanelButton>
          </Box>
        </Row>
      </Box>
      {/* Beside the list the panel can run past the fold, so its actions come first. In the sheet
          they stay at the bottom, near the thumb. */}
      {beside ? <Box border="bottom">{actions}</Box> : null}
      <Box key={findingId} flexSize="fill" overflow="scrollY" padding="2u">
        <Rows spacing="2u">{children}</Rows>
      </Box>
      {beside ? null : <Box border="top">{actions}</Box>}
    </>
  );
}

function PanelButton({
  label,
  keys,
  disabled,
  onClick,
  children,
}: {
  label: string;
  keys?: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={label}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {keys ? <Shortcut keys={keys} /> : null}
      </TooltipContent>
    </Tooltip>
  );
}

/** How strict the finding's check is in its language, and the way to change it. */
export function QaCheckSettingCard({
  organizationSlug,
  projectId,
  checkType,
  locale,
  onOpen,
}: {
  organizationSlug: string;
  projectId: string;
  checkType: string;
  locale: string;
  onOpen?: (checkType: string) => void;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  // The project's QA page keeps the same query.
  const list = useQuery({
    queryKey: ["project-qa-reports", organizationSlug, projectId],
    queryFn: () =>
      createProjectQaReportClient(client).listReports({ param: { organizationSlug, projectId } }),
    staleTime: 60_000,
  });
  const settings = list.data?.settings;
  const setting = settings
    ? resolveQaPolicy(settings.checks)[checkType as TranslationQaCheckType]
    : undefined;
  if (!setting) return null;
  const level = qaCheckLevelForLocale(setting, locale);
  const ownLevel = Boolean(setting.locales?.[normalizeQaLocale(locale)]);
  return (
    <Box border="standard" borderRadius="medium" padding="1.5u">
      <Rows spacing="1u">
        <Row spacing="1u" alignX="spaceBetween" alignY="center">
          <Text size="small" weight="medium">
            {intl.formatMessage(messages.checkSetting)}
          </Text>
          <Badge
            variant={
              !level.enabled ? "outline" : level.severity === "error" ? "destructive" : "warning"
            }
          >
            {intl.formatMessage(
              !level.enabled
                ? messages.settingOff
                : isQaCheckMustFix(setting, locale)
                  ? messages.settingMustFix
                  : level.severity === "error"
                    ? messages.settingBlocking
                    : messages.settingWarning,
            )}
          </Badge>
        </Row>
        <Text size="xsmall" tone="subtle">
          {ownLevel
            ? intl.formatMessage(messages.checkSettingLocale, {
                language: formatLocaleDisplayName(intl, locale),
              })
            : intl.formatMessage(messages.checkSettingAll)}
        </Text>
        <Button
          variant="outline"
          size="sm"
          width="content"
          {...(onOpen
            ? { onClick: () => onOpen(checkType) }
            : {
                render: (
                  <Link
                    href={`${buildProjectPath(organizationSlug, projectId, "qa")}?settings=${encodeURIComponent(checkType)}`}
                  />
                ),
              })}
        >
          <GearIcon data-icon="inline-start" />
          {intl.formatMessage(messages.changeSetting)}
        </Button>
      </Rows>
    </Box>
  );
}
