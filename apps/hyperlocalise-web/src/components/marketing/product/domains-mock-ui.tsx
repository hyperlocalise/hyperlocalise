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
import { useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { SEAFOAM_MESH_GRADIENT_SRC } from "@/components/marketing/hero-frame-mesh-stage";
import { REQUEST_DEMO_URL } from "@/components/marketing/request-demo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { domainsMockMessages } from "./domains-mock-ui.messages";
import {
  MarketingMockShell,
  type MarketingMockMeshPosition,
  type MarketingMockVariant,
} from "./marketing-mock-shell";
import { MarketingMockUseCaseSelector } from "./marketing-mock-use-case-selector";

type AuditFocus = "localisation" | "seo" | "aeo";

export type DomainsAuditFocus = AuditFocus;

export function DomainsAuditDashboard({ focus }: { focus: AuditFocus }) {
  const intl = useIntl();

  const dimensions = useMemo(
    () => [
      {
        id: "localisation" as const,
        label: intl.formatMessage(domainsMockMessages.dimensionLocalisation),
        value: 64,
        tone: "watch" as const,
      },
      {
        id: "seo" as const,
        label: intl.formatMessage(domainsMockMessages.dimensionSeo),
        value: 78,
        tone: "info" as const,
      },
      {
        id: "aeo" as const,
        label: intl.formatMessage(domainsMockMessages.dimensionAeo),
        value: 71,
        tone: "info" as const,
      },
    ],
    [intl],
  );

  const issues = useMemo(
    () => [
      {
        id: "localisation" as const,
        message: intl.formatMessage(domainsMockMessages.issueHreflang),
      },
      {
        id: "seo" as const,
        message: intl.formatMessage(domainsMockMessages.issueMeta),
      },
      {
        id: "aeo" as const,
        message: intl.formatMessage(domainsMockMessages.issueAeo),
      },
    ],
    [intl],
  );

  return (
    <div className="flex w-full flex-col overflow-hidden rounded-xl border border-border-faint bg-background/90 shadow-raised backdrop-blur-sm">
      <Box
        display="flex"
        flexWrap="wrap"
        alignY="start"
        alignX="spaceBetween"
        spacing="1.5u"
        border="bottom"
        borderTone="faint"
        paddingX="2u"
        paddingY="1.5u"
      >
        <Rows spacing="0.5u">
          <Text tagName="div" size="small" weight="semibold" tone="content">
            <FormattedMessage {...domainsMockMessages.auditPanelTitle} />
          </Text>
          <Text tagName="div" size="xsmall" tone="subtle">
            <FormattedMessage {...domainsMockMessages.lastRunLabel} />
          </Text>
        </Rows>
        <Box textAlign="end">
          <div className="text-[10px] font-medium tracking-wide uppercase text-muted-foreground">
            <FormattedMessage {...domainsMockMessages.overallScore} />
          </div>
          <div className="font-heading text-3xl font-medium text-foreground">82</div>
          <Text tagName="div" size="xsmall" tone="subtle">
            <FormattedMessage {...domainsMockMessages.scoreDelta} />
          </Text>
        </Box>
      </Box>

      <Box paddingX="2u" paddingY="2u" display="flex" flexDirection="column" spacing="2u">
        <Rows spacing="1.5u">
          {dimensions.map((dimension) => {
            const isFocused = dimension.id === focus;
            return (
              <div
                key={dimension.id}
                className={cn(
                  "space-y-1.5 rounded-lg border px-3 py-2.5 transition-colors",
                  isFocused ? "border-primary-border bg-primary-muted" : "border-transparent",
                )}
              >
                <Row
                  spacing="1.5u"
                  alignX="spaceBetween"
                  alignY="center"
                  textSize="xsmall"
                  width="auto"
                >
                  <span
                    className={cn(
                      isFocused ? "font-medium text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {dimension.label}
                  </span>
                  <Text tagName="span" weight="medium" tone="content" size="inherit">
                    {dimension.value}
                  </Text>
                </Row>
                <div className="h-1.5 overflow-hidden rounded-full bg-border/50">
                  <div
                    className={cn(
                      "h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none",
                      dimension.tone === "watch" && "bg-warning-solid",
                      dimension.tone === "info" && "bg-info-solid",
                    )}
                    style={{ width: `${dimension.value}%` }}
                  />
                </div>
              </div>
            );
          })}
        </Rows>

        <Box
          display="flex"
          flexDirection="column"
          spacing="1u"
          border="top"
          borderTone="faint"
          paddingTop="1.5u"
        >
          <Text tagName="div" size="xsmall" weight="semibold" tone="content">
            <FormattedMessage {...domainsMockMessages.issuesTitle} />
          </Text>
          <ul className="space-y-2 text-xs leading-relaxed">
            {issues.map((issue) => (
              <li
                key={issue.id}
                className={cn(
                  "rounded-md px-2 py-1.5",
                  issue.id === focus
                    ? "border border-destructive-border bg-destructive-muted text-destructive"
                    : "text-muted-foreground",
                )}
              >
                {issue.message}
              </li>
            ))}
          </ul>
        </Box>
      </Box>
    </div>
  );
}

export function DomainsMockUI({
  priority = false,
  pauseAutoplay: _pauseAutoplay = false,
  renderCta,
  variant = "full",
  aside,
  meshPosition = "left",
  showMesh = true,
  className,
}: {
  priority?: boolean;
  pauseAutoplay?: boolean;
  renderCta?: () => ReactNode;
  variant?: MarketingMockVariant;
  aside?: ReactNode;
  meshPosition?: MarketingMockMeshPosition;
  showMesh?: boolean;
  className?: string;
}) {
  const intl = useIntl();

  const useCases = useMemo(
    () => [
      {
        id: "localisation",
        title: intl.formatMessage(domainsMockMessages.useCaseLocalisationTitle),
        description: intl.formatMessage(domainsMockMessages.useCaseLocalisationDescription),
      },
      {
        id: "seo",
        title: intl.formatMessage(domainsMockMessages.useCaseSeoTitle),
        description: intl.formatMessage(domainsMockMessages.useCaseSeoDescription),
      },
      {
        id: "aeo",
        title: intl.formatMessage(domainsMockMessages.useCaseAeoTitle),
        description: intl.formatMessage(domainsMockMessages.useCaseAeoDescription),
      },
    ],
    [intl],
  );

  const focusByUseCase: Record<string, AuditFocus> = {
    localisation: "localisation",
    seo: "seo",
    aeo: "aeo",
  };

  const [activeId, setActiveId] = useState(useCases[0]?.id ?? "localisation");
  const focus = focusByUseCase[activeId] ?? "localisation";

  const sidebar =
    variant === "full" ? (
      <MarketingMockUseCaseSelector
        eyebrow={domainsMockMessages.eyebrow}
        headline={domainsMockMessages.headline}
        useCases={useCases}
        activeId={activeId}
        onSelect={setActiveId}
        cta={
          renderCta === undefined ? (
            <Button
              variant="outline"
              size="lg"
              render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
              className="cursor-pointer rounded-sm"
            >
              <FormattedMessage {...domainsMockMessages.requestDemo} />
            </Button>
          ) : (
            renderCta()
          )
        }
      />
    ) : undefined;

  return (
    <MarketingMockShell
      visual={<DomainsAuditDashboard focus={focus} />}
      sidebar={sidebar}
      aside={aside}
      meshSrc={SEAFOAM_MESH_GRADIENT_SRC}
      priority={priority}
      variant={variant}
      meshPosition={meshPosition}
      showMesh={showMesh}
      className={className}
    />
  );
}
