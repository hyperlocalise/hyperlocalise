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
import type { ReactElement } from "react";
import { GearIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import type { TranslationQaCheckType } from "@/packages/qa/setting-checks/qa-check";
import {
  isQaCheckMustFix,
  normalizeQaLocale,
  qaCheckLevelForLocale,
  resolveQaPolicy,
} from "@/packages/qa/setting-checks/qa-policy";
import type { ProjectQaSettings } from "@/packages/qa/setting-checks/qa-settings";

import { qaFindingsTableMessages as messages } from "./qa-findings-table.messages";

/** How strict the finding's check is in its language, and the way to change it. */
export function QaCheckSettingCard({
  checks,
  checkType,
  locale,
  settingsLink,
  onOpen,
}: {
  /** The project's levels, which `resolveQaPolicy` completes. */
  checks: ProjectQaSettings["checks"];
  checkType: string;
  locale: string;
  /** Leads to the check's setting, where these settings can't open here. */
  settingsLink: ReactElement;
  onOpen?: (checkType: string) => void;
}) {
  const intl = useIntl();
  const setting = resolveQaPolicy(checks)[checkType as TranslationQaCheckType];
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
          {...(onOpen ? { onClick: () => onOpen(checkType) } : { render: settingsLink })}
        >
          <GearIcon data-icon="inline-start" />
          {intl.formatMessage(messages.changeSetting)}
        </Button>
      </Rows>
    </Box>
  );
}
