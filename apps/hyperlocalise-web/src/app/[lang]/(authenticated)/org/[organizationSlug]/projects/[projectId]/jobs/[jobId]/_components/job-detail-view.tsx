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
import { Grid } from "@/components/ui/layout/grid";
import { createContext, createElement, useEffect, useRef, useState, type ReactNode } from "react";
import { CaretDownIcon, type Icon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  StatusPanelColumn,
  StatusPanelProperty,
  StatusPanelTitle,
} from "@/components/ui/status-panel";
import { Text, TypographyH1, TypographyH4 } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

import {
  defaultRenderError,
  type JobDetailBackLinkRenderer,
  type JobDetailErrorRenderer,
} from "./job-detail-shared";
import { JobDetailSkeleton } from "./job-detail-skeleton";
import { buildJobsListHref } from "./job-detail-types";
import { jobDetailViewMessages as messages } from "./job-detail-view.messages";

/** Job titles are often generated file names, so they get a heading size that fits one or two lines. */
export const JOB_TITLE_CLASS = "text-2xl leading-tight tracking-[-0.02em] break-words md:text-3xl";

export type JobDetailViewMetric = {
  icon: Icon;
  label: string;
};

export type JobDetailViewProperty = {
  id?: string;
  icon: Icon;
  label: string;
  value: ReactNode;
};

// Run details render beside the task on wide screens and beside the selected event otherwise.
export const JobInspectorHost = createContext<HTMLDivElement | null>(null);

function MetricItem({ icon, label }: JobDetailViewMetric) {
  return (
    <Box
      tagName="span"
      display="inline-flex"
      minWidth="0"
      alignY="center"
      spacing="1u"
      textSize="small"
      textTone="subtle"
    >
      {createElement(icon, { className: "size-4 shrink-0 text-muted-foreground" })}
      <Text tagName="span" lineClamp={1} size="inherit">
        {label}
      </Text>
    </Box>
  );
}

function CompactPropertyRow({
  framed,
  icon,
  label,
  value,
}: JobDetailViewProperty & { framed: boolean }) {
  const intl = useIntl();

  if (!framed) {
    return (
      <StatusPanelProperty icon={icon} label={label}>
        {value ?? intl.formatMessage(messages.emptyValue)}
      </StatusPanelProperty>
    );
  }

  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-start gap-2 py-2">
      <dt className="flex min-w-0 items-start gap-2 text-sm/5 text-muted-foreground">
        {createElement(icon, { "aria-hidden": true, className: "mt-0.75 size-3.5 shrink-0" })}
        {label}
      </dt>
      <dd className="min-w-0 overflow-hidden wrap-break-word text-sm leading-5 text-foreground">
        {value ?? intl.formatMessage(messages.emptyValue)}
      </dd>
    </div>
  );
}

function PropertiesCard({
  framed = true,
  properties,
  secondaryProperties = [],
}: {
  /** Off under a status panel, whose groups have no frames either. */
  framed?: boolean;
  properties: JobDetailViewProperty[];
  secondaryProperties?: JobDetailViewProperty[];
}) {
  const [showMore, setShowMore] = useState(false);
  const hasSecondary = secondaryProperties.length > 0;
  const intl = useIntl();

  return (
    <Box
      tagName="section"
      {...(framed
        ? { borderRadius: "medium", border: "standard", background: "surface", padding: "2u" }
        : null)}
    >
      {framed ? (
        <TypographyH4 tagName="h2">
          <FormattedMessage {...messages.propertiesHeading} />
        </TypographyH4>
      ) : (
        <StatusPanelTitle>
          <FormattedMessage {...messages.propertiesHeading} />
        </StatusPanelTitle>
      )}
      {hasSecondary ? (
        <Collapsible open={showMore} onOpenChange={setShowMore}>
          <dl className={framed ? "mt-3" : "mt-1.5"}>
            {properties.map((property) => (
              <CompactPropertyRow key={property.label} framed={framed} {...property} />
            ))}
            <CollapsibleContent>
              {secondaryProperties.map((property) => (
                <CompactPropertyRow key={property.label} framed={framed} {...property} />
              ))}
            </CollapsibleContent>
          </dl>
          <CollapsibleTrigger
            className="mt-3 inline-flex items-center gap-1.5 rounded-md py-1 text-sm font-medium text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:text-foreground"
            aria-label={intl.formatMessage(
              showMore
                ? messages.hideSecondaryPropertiesAriaLabel
                : messages.showSecondaryPropertiesAriaLabel,
            )}
          >
            {showMore ? (
              <FormattedMessage {...messages.showLess} />
            ) : (
              <FormattedMessage {...messages.showMore} />
            )}
            <CaretDownIcon
              className={cn("size-4 transition-transform", showMore && "rotate-180")}
            />
          </CollapsibleTrigger>
        </Collapsible>
      ) : (
        <dl className={framed ? "mt-3" : "mt-1.5"}>
          {properties.map((property) => (
            <CompactPropertyRow key={property.label} framed={framed} {...property} />
          ))}
        </dl>
      )}
    </Box>
  );
}

export function JobDetailView({
  buildJobsListHref: buildJobsListHrefProp = buildJobsListHref,
  error,
  headerActions,
  isLoading,
  jobId,
  metrics = [],
  organizationSlug,
  projectId,
  properties,
  renderBackLink,
  renderError = defaultRenderError,
  renderMain,
  secondaryProperties = [],
  statusPanel,
  title,
}: {
  buildJobsListHref?: typeof buildJobsListHref;
  error?: unknown;
  headerActions?: ReactNode;
  isLoading: boolean;
  jobId: string;
  metrics?: JobDetailViewMetric[];
  organizationSlug: string;
  projectId: string;
  properties: JobDetailViewProperty[];
  renderBackLink?: JobDetailBackLinkRenderer;
  renderError?: JobDetailErrorRenderer;
  renderMain?: () => ReactNode;
  secondaryProperties?: JobDetailViewProperty[];
  /** The state of the work, above the properties. An event's details take its place while open. */
  statusPanel?: ReactNode;
  title?: ReactNode;
}) {
  const [inspectorHost, setInspectorHost] = useState<HTMLDivElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  // The two layouts of the side column have a host each.
  const hasStatusPanel = Boolean(statusPanel);
  useEffect(() => {
    if (!host.current || !window.matchMedia) return;
    const wide = window.matchMedia("(min-width: 80rem)");
    const syncHost = () => setInspectorHost(wide.matches ? host.current : null);
    syncHost();
    wide.addEventListener("change", syncHost);
    return () => wide.removeEventListener("change", syncHost);
  }, [isLoading, error, hasStatusPanel]);
  const jobsListHref = buildJobsListHrefProp(organizationSlug, projectId);
  const intl = useIntl();

  if (isLoading) {
    return <JobDetailSkeleton />;
  }

  return (
    <Box
      data-testid="page-job-detail"
      tagName="main"
      centered
      width="full"
      maxWidth="page"
      display="flex"
      flexDirection="column"
      spacing="2.5u"
    >
      <Row spacing="2u" alignY="start" alignX="spaceBetween" collapseBelow="small">
        <Box minWidth="0">
          {renderBackLink?.({
            href: jobsListHref,
            children: intl.formatMessage(messages.jobsBackLink),
          })}
          {typeof title === "string" || title == null ? (
            <TypographyH1 className={JOB_TITLE_CLASS}>{title ?? jobId}</TypographyH1>
          ) : (
            title
          )}
          {metrics.length > 0 ? (
            <Box paddingTop="1u">
              <Row spacing="3u" spacingY="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                {metrics.map((metric) => (
                  <MetricItem key={metric.label} {...metric} />
                ))}
              </Row>
            </Box>
          ) : null}
        </Box>
        {headerActions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
            {headerActions}
          </div>
        ) : null}
      </Row>

      {error ? renderError({ error }) : null}

      {!error ? (
        <Grid columns={{ base: 1, extraLarge: ["fill", "20rem"] }} spacing="2.5u">
          <JobInspectorHost.Provider value={inspectorHost}>
            <Rows spacing="2.5u" minWidth="0">
              {renderMain?.()}
            </Rows>
          </JobInspectorHost.Provider>
          {/* The padding is room for the panel's controls, which reach 8px past its text. */}
          <aside className="-mx-2 flex min-w-0 flex-col gap-4 px-2 xl:sticky xl:top-5 xl:self-start xl:max-h-[calc(100dvh-2.5rem)] xl:overflow-y-auto">
            {statusPanel ? (
              <StatusPanelColumn detailsRef={host}>
                {statusPanel}
                <PropertiesCard
                  framed={false}
                  properties={properties}
                  secondaryProperties={secondaryProperties}
                />
              </StatusPanelColumn>
            ) : (
              <>
                <PropertiesCard properties={properties} secondaryProperties={secondaryProperties} />
                <div ref={host} className="empty:hidden" />
              </>
            )}
          </aside>
        </Grid>
      ) : null}
    </Box>
  );
}
