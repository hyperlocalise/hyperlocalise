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
import { createElement, useEffect, useRef, useState, type ReactNode } from "react";
import { CaretDownIcon, type Icon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  StatusPanelColumn,
  StatusPanelProperty,
  StatusPanelTitle,
} from "@/components/ui/status-panel";
import { Text, Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

import {
  defaultRenderError,
  type JobDetailBackLinkRenderer,
  type JobDetailErrorRenderer,
} from "./job-detail-shared";
import { JobDetailSkeleton } from "./job-detail-skeleton";
import { buildJobsListHref } from "./job-detail-types";
import { jobPropertiesGroupMessages } from "@/packages/jobs/completing-jobs/job-properties-group.messages";
import { JobInspectorHost } from "@/packages/jobs/following-jobs/job-inspector-host";
import { jobDetailViewMessages as messages } from "./job-detail-view.messages";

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
        <Title tagName="h2" typographyRole="card-title">
          <FormattedMessage {...jobPropertiesGroupMessages.propertiesHeading} />
        </Title>
      ) : (
        <StatusPanelTitle>
          <FormattedMessage {...messages.detailsHeading} />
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
          <Box paddingTop="1u">
            {" "}
            <CollapsibleTrigger
              variant="text"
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
          </Box>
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
  headerDone,
  headerNotice,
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
  /** The `markAt()` of `useDoneMark`, for what the header's buttons did. */
  headerDone?: ReactNode;
  /** What the header's buttons could not do, shown under them. */
  headerNotice?: ReactNode;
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
      spacing="3u"
    >
      <Row spacing="2u" alignY="start" alignX="spaceBetween" collapseBelow="small">
        <Box minWidth="0">
          {renderBackLink?.({
            href: jobsListHref,
            children: intl.formatMessage(messages.jobsBackLink),
          })}
          {typeof title === "string" || title == null ? (
            <Title tagName="h1" typographyRole="page-title" breakBehavior="word">
              {title ?? jobId}
            </Title>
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
          <Box
            position="relative"
            display="flex"
            flexWrap="wrap"
            flexSize="fixed"
            alignY="center"
            spacing="1u"
          >
            {headerActions}
            {/* In the space under the buttons, so a long title doesn't wrap again while it shows. */}
            {headerDone ? (
              <div className="absolute start-0 top-full mt-1 sm:start-auto sm:end-0">
                {headerDone}
              </div>
            ) : null}
          </Box>
        ) : null}
      </Row>

      {headerNotice}

      {error ? renderError({ error }) : null}

      {!error ? (
        <Grid columns={{ base: 1, extraLarge: ["fill", "20rem"] }} spacing="3u">
          <JobInspectorHost.Provider value={inspectorHost}>
            <Rows spacing="3u" minWidth="0">
              {renderMain?.()}
            </Rows>
          </JobInspectorHost.Provider>
          {/* The padding is room for the panel's controls, which reach 8px past its text. */}
          <aside className="flex min-w-0 flex-col xl:sticky xl:top-5 xl:self-start xl:max-h-[calc(100dvh-2.5rem)]">
            <ScrollArea bleed="1u">
              <Rows spacing="2u">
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
                    <PropertiesCard
                      properties={properties}
                      secondaryProperties={secondaryProperties}
                    />
                    <div ref={host} className="empty:hidden" />
                  </>
                )}
              </Rows>
            </ScrollArea>
          </aside>
        </Grid>
      ) : null}
    </Box>
  );
}
