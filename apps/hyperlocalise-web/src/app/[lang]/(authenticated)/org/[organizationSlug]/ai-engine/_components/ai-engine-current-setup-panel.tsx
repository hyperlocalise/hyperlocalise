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
import { FormattedMessage, useIntl } from "react-intl";

import { formatRelativeTimestamp } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/workspace-files-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";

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
  const intl = useIntl();
  if (isLoading) {
    return <Skeleton shape="control" height={36} width="full" aria-hidden />;
  }

  const validatedLabel = lastValidatedAt ? formatRelativeTimestamp(lastValidatedAt, intl) : null;

  return (
    <div className="rounded-lg border border-border bg-card px-5 py-4 text-card-foreground">
      <Row spacing="2u" alignX="spaceBetween" alignY="start" wrap="wrap" constrainChildren={false}>
        <div className="space-y-1">
          <Text size="small" weight="medium" tone="content">
            <FormattedMessage {...aiEnginePageContentMessages.currentSetupTitle} />
          </Text>
          <Text size="small" tone="subtle">
            <FormattedMessage {...aiEnginePageContentMessages.currentSetupDescription} />
          </Text>
        </div>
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

      <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SetupField
          label={<FormattedMessage {...aiEnginePageContentMessages.currentSetupProviderLabel} />}
          value={
            <span className="inline-flex flex-wrap items-center gap-2">
              {providerLabel}
              {isIncluded ? (
                <Badge variant="outline" size="sm">
                  <FormattedMessage {...aiEnginePageContentMessages.includedBadge} />
                </Badge>
              ) : null}
            </span>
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
              value={validatedLabel ?? "—"}
            />
          </>
        ) : null}
      </dl>
    </div>
  );
}
