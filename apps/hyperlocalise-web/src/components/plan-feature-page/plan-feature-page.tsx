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
import { CheckIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { usePlanLimits, usePlanWayOut } from "@/components/billing/use-plan-limits";
import { AutomationsMockUI } from "@/components/marketing/product/automations-mock-ui";
import { GuidelineMockUI } from "@/components/marketing/product/guideline-mock-ui";
import type { MarketingMockMeshPosition } from "@/components/marketing/product/marketing-mock-shell";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { CurrentPlan, PlanFeatureTitle, PlanWayOutAction } from "@/components/ui/plan-limit";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";

import {
  automationsBenefitMessages,
  guidelinesBenefitMessages,
  planFeaturePageTitles,
  queriesBenefitMessages,
} from "./plan-feature-page.messages";

export type PlanPageFeature = keyof typeof planFeaturePageTitles;

const BENEFITS: Record<PlanPageFeature, readonly MessageDescriptor[]> = {
  automations: Object.values(automationsBenefitMessages),
  guidelines: Object.values(guidelinesBenefitMessages),
  "queries-board": Object.values(queriesBenefitMessages),
};

const mockProps = {
  variant: "embedded" as const,
  pauseAutoplay: false,
  renderCta: () => null,
  meshPosition: "left" as const satisfies MarketingMockMeshPosition,
};

/** What the feature looks like, with the plan that has it beside it. */
function Showcase({ feature, aside }: { feature: PlanPageFeature; aside: ReactNode }) {
  switch (feature) {
    case "automations":
      return <AutomationsMockUI {...mockProps} aside={aside} />;
    case "guidelines":
      return <GuidelineMockUI {...mockProps} aside={aside} />;
    case "queries-board":
      return (
        <Box border="standard" borderRadius="panel" padding="4u">
          {aside}
        </Box>
      );
  }
}

/**
 * The page of a feature that isn't in the workspace's plan: which plan has it, what it does, and
 * the way there. It takes the place of the page itself.
 */
export function PlanFeaturePage({
  feature,
  organizationSlug,
}: {
  feature: PlanPageFeature;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const { data, isPending } = usePlanLimits(organizationSlug);
  const wayOut = usePlanWayOut(organizationSlug, feature);
  const title = intl.formatMessage(planFeaturePageTitles[feature]);

  return (
    <PageShell>
      <PageHeader title={title} />
      <Box tagName="section" aria-label={title}>
        <Showcase
          feature={feature}
          aside={
            <Rows spacing="3u">
              <Rows spacing="0.5u">
                {isPending ? (
                  // The plans come a moment later, and a sentence that changes is hard to read.
                  <>
                    <Skeleton height={8} width={64} />
                    <Skeleton height={5} width={48} />
                  </>
                ) : (
                  <>
                    <Title tagName="h2" typographyRole="page-title">
                      <PlanFeatureTitle
                        feature={feature}
                        neededPlan={data?.featurePlans[feature]?.name}
                      />
                    </Title>
                    <Text size="small">
                      <CurrentPlan plan={data?.plan.name} />
                    </Text>
                  </>
                )}
              </Rows>
              <List size="small">
                {BENEFITS[feature].map((benefit) => (
                  <ListItem key={benefit.id}>
                    <Row spacing="1u" alignY="start">
                      <CheckIcon
                        aria-hidden
                        weight="bold"
                        className="mt-0.5 size-4 shrink-0 text-success"
                      />
                      <Text tagName="span" size="inherit">
                        <FormattedMessage {...benefit} />
                      </Text>
                    </Row>
                  </ListItem>
                ))}
              </List>
              <PlanWayOutAction wayOut={wayOut} />
            </Rows>
          }
        />
      </Box>
    </PageShell>
  );
}
