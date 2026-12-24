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
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { CaretDownIcon, CaretUpIcon, GearIcon, XIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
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

/** One finding in full, beside the list. */
export function QaFindingPanel({
  title,
  icon,
  tone,
  position,
  onMove,
  onClose,
  footer,
  children,
}: {
  title: string;
  icon: ReactNode;
  tone: "error" | "warning" | "settled";
  position: { index: number; count: number };
  onMove: (step: -1 | 1) => void;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  const intl = useIntl();
  return (
    <aside
      aria-label={intl.formatMessage(messages.detailsLabel)}
      className="sticky top-20 flex max-h-[calc(100dvh-6rem)] min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card max-lg:order-first"
    >
      <Box border="bottom" paddingX="1.5u" paddingY="1u">
        <Row spacing="1u" alignY="center">
          {icon}
          <Box flexSize="fill">
            <Text
              tagName="span"
              size="small"
              weight="semibold"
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
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={position.index === 0}
              aria-label={intl.formatMessage(messages.previousFinding)}
              onClick={() => onMove(-1)}
            >
              <CaretUpIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={position.index === position.count - 1}
              aria-label={intl.formatMessage(messages.nextFinding)}
              onClick={() => onMove(1)}
            >
              <CaretDownIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={intl.formatMessage(messages.closeDetails)}
              onClick={onClose}
            >
              <XIcon />
            </Button>
          </Box>
        </Row>
      </Box>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <Rows spacing="2u">{children}</Rows>
      </div>
      <Box border="top" paddingX="1.5u" paddingY="1u">
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          {footer}
        </Row>
      </Box>
    </aside>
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
