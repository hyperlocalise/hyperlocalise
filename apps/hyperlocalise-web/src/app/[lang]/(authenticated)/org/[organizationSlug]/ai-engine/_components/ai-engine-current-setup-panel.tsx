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
import type { ReactNode } from "react";
import { GearSixIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";
import { RelativeTime } from "@/components/ui/relative-time";

import { aiEnginePageContentMessages } from "./ai-engine-page-content.messages";

type AiEngineCurrentSetupPanelProps = {
  isLoading: boolean;
  providerLabel: string;
  isIncluded: boolean;
  defaultModel: string;
  maskedApiKeySuffix?: string;
  lastValidatedAt?: string;
  onManageProvider?: () => void;
  manageDisabled?: boolean;
};

function SetupField({
  label,
  value,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className="text-sm text-foreground">{value}</dd>
    </div>
  );
}

export function AiEngineCurrentSetupPanel({
  isLoading,
  providerLabel,
  isIncluded,
  defaultModel,
  maskedApiKeySuffix,
  lastValidatedAt,
  onManageProvider,
  manageDisabled = false,
}: AiEngineCurrentSetupPanelProps) {
  if (isLoading) {
    return <Skeleton shape="control" height={36} width="full" aria-hidden />;
  }

  return (
    <Box
      display="flex"
      flexDirection="column"
      spacing="2u"
      border="standard"
      borderRadius="medium"
      background="surface"
      paddingX="2.5u"
      paddingY="2u"
      textTone="content"
    >
      <Row spacing="2u" alignX="spaceBetween" alignY="start" wrap="wrap" constrainChildren={false}>
        <Rows spacing="0.5u">
          <Text size="small" weight="medium" tone="content">
            <FormattedMessage {...aiEnginePageContentMessages.currentSetupTitle} />
          </Text>
          <Text size="small" tone="subtle">
            <FormattedMessage {...aiEnginePageContentMessages.currentSetupDescription} />
          </Text>
        </Rows>
        {!isIncluded && onManageProvider ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={manageDisabled}
            onClick={onManageProvider}
          >
            <GearSixIcon className="size-4" />
            <FormattedMessage {...aiEnginePageContentMessages.manageProviderAction} />
          </Button>
        ) : null}
      </Row>

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SetupField
          label={<FormattedMessage {...aiEnginePageContentMessages.currentSetupProviderLabel} />}
          value={
            <Box tagName="span" display="inline-flex" flexWrap="wrap" alignY="center" spacing="1u">
              {providerLabel}
              {isIncluded ? (
                <Badge variant="outline" size="sm">
                  <FormattedMessage {...aiEnginePageContentMessages.includedBadge} />
                </Badge>
              ) : null}
            </Box>
          }
        />
        <SetupField
          label={<FormattedMessage {...aiEnginePageContentMessages.currentSetupModelLabel} />}
          value={defaultModel}
        />
        {!isIncluded ? (
          <>
            <SetupField
              label={<FormattedMessage {...aiEnginePageContentMessages.currentSetupApiKeyLabel} />}
              value={
                maskedApiKeySuffix ? (
                  <Text tagName="span" font="mono" size="small">{`••••${maskedApiKeySuffix}`}</Text>
                ) : (
                  "—"
                )
              }
            />
            <SetupField
              label={
                <FormattedMessage {...aiEnginePageContentMessages.currentSetupValidatedLabel} />
              }
              value={<RelativeTime value={lastValidatedAt} />}
            />
          </>
        ) : null}
      </dl>
    </Box>
  );
}
