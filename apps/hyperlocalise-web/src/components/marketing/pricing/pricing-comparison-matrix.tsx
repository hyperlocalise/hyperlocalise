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

import type { Icon } from "@phosphor-icons/react";
import {
  BookOpenTextIcon,
  LightningIcon,
  GaugeIcon,
  StackIcon,
  ShieldIcon,
  CheckIcon,
} from "@phosphor-icons/react/ssr";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, TypographyH2, TypographyH3, TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import type {
  PricingMatrixCell,
  PricingMatrixSection,
  PricingPlan,
  PricingPlanId,
} from "./pricing-page-content";
import { pricingPlanOrder } from "./pricing-page-content";
import { createElement } from "react";

type PricingComparisonMatrixProps = {
  plans: readonly PricingPlan[];
  sections: readonly PricingMatrixSection[];
  heading: string;
  subcopy: string;
  includedAriaLabel: string;
  notIncludedAriaLabel: string;
};

const sectionIcons: Record<string, { icon: Icon; className: string }> = {
  workspace: {
    icon: StackIcon,
    className: "bg-primary-muted text-primary",
  },
  usage: {
    icon: GaugeIcon,
    className: "bg-primary-muted text-primary",
  },
  guidelines: {
    icon: BookOpenTextIcon,
    className: "bg-primary-muted text-primary",
  },
  "queries-automation": {
    icon: LightningIcon,
    className: "bg-primary-muted text-primary",
  },
  enterprise: {
    icon: ShieldIcon,
    className: "bg-primary-muted text-primary",
  },
};

function MatrixCellValue({
  cell,
  includedAriaLabel,
  notIncludedAriaLabel,
}: {
  cell: PricingMatrixCell;
  includedAriaLabel: string;
  notIncludedAriaLabel: string;
}) {
  if (cell.kind === "check") {
    return (
      <span
        role="img"
        aria-label={includedAriaLabel}
        className="inline-flex size-5 items-center justify-center rounded-full bg-primary-muted text-primary"
      >
        <CheckIcon className="size-3" weight="bold" aria-hidden />
      </span>
    );
  }

  if (cell.kind === "dash") {
    return (
      <span role="img" className="text-muted-foreground/60" aria-label={notIncludedAriaLabel}>
        —
      </span>
    );
  }

  return (
    <Text tagName="span" size="small" weight="medium" tone="content">
      {cell.value}
    </Text>
  );
}

export function PricingComparisonMatrix({
  plans,
  sections,
  heading,
  subcopy,
  includedAriaLabel,
  notIncludedAriaLabel,
}: PricingComparisonMatrixProps) {
  const planById = Object.fromEntries(plans.map((plan) => [plan.id, plan])) as Record<
    PricingPlanId,
    PricingPlan
  >;

  return (
    <section aria-labelledby="pricing-compare-heading" className="space-y-10">
      <div className="flex flex-col gap-3 max-w-2xl">
        <TypographyH2
          id="pricing-compare-heading"
          className="pb-0 text-3xl leading-tight tracking-[-0.03em] sm:text-4xl md:text-4xl"
        >
          {heading}
        </TypographyH2>
        <TypographyP className="sm:text-lg" tone="subtle">
          {subcopy}
        </TypographyP>
      </div>

      <div className="max-xl:overflow-x-auto">
        <div className="min-w-[48rem] xl:min-w-0">
          <div className="sticky top-16 z-30 grid grid-cols-[minmax(12rem,1.4fr)_repeat(4,minmax(6.5rem,1fr))] items-stretch gap-x-3 border-b border-border bg-background">
            <Box aria-hidden minWidth="0" />
            {pricingPlanOrder.map((planId) => {
              const plan = planById[planId];
              return (
                <div
                  key={planId}
                  className={cn(
                    "min-w-0 rounded-t-xl px-2 pt-5 pb-4 text-center",
                    plan.popular && "border-t-2 border-primary bg-primary-solid/[0.05]",
                  )}
                >
                  <p
                    className={cn(
                      "text-sm font-semibold",
                      plan.popular ? "text-primary" : "text-foreground",
                    )}
                  >
                    {plan.name}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {plan.price}
                    {plan.priceSuffix ? ` ${plan.priceSuffix}` : null}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="divide-y divide-border">
            {sections.map((section) => {
              const sectionIcon = sectionIcons[section.id];
              const Icon = sectionIcon?.icon;

              return (
                <Box
                  display="flex"
                  flexDirection="column"
                  spacing="2.5u"
                  key={section.id}
                  paddingY="4u"
                >
                  <Box display="flex" flexDirection="column" spacing="1u" maxWidth="form">
                    <Row spacing="1.5u" alignY="center">
                      {Icon ? (
                        <span
                          aria-hidden
                          className={cn(
                            "inline-flex size-9 shrink-0 items-center justify-center rounded-lg",
                            sectionIcon.className,
                          )}
                        >
                          {createElement(Icon, { className: "size-4" })}
                        </span>
                      ) : null}
                      <TypographyH3 className="md:text-lg" size="large">
                        {section.title}
                      </TypographyH3>
                    </Row>
                    <TypographyP size="small" tone="subtle">
                      {section.description}
                    </TypographyP>
                  </Box>

                  <div className="divide-y divide-border border-t border-border">
                    {section.rows.map((row) => (
                      <div
                        key={row.id}
                        className="grid grid-cols-[minmax(12rem,1.4fr)_repeat(4,minmax(6.5rem,1fr))] items-stretch gap-x-3"
                      >
                        <Box
                          display="flex"
                          flexDirection="column"
                          spacing="0.5u"
                          minWidth="0"
                          paddingY="2u"
                        >
                          <Text size="small" tone="content">
                            {row.label}
                          </Text>
                          {row.detail ? (
                            <Text size="xsmall" lineHeight="snug" tone="subtle">
                              {row.detail}
                            </Text>
                          ) : null}
                        </Box>
                        {pricingPlanOrder.map((planId) => (
                          <div
                            key={planId}
                            className={cn(
                              "flex items-center justify-center py-4 text-center",
                              planById[planId].popular && "bg-primary-solid/[0.05]",
                            )}
                          >
                            <MatrixCellValue
                              cell={row.cells[planId]}
                              includedAriaLabel={includedAriaLabel}
                              notIncludedAriaLabel={notIncludedAriaLabel}
                            />
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </Box>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
