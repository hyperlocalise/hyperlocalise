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
import { NoValue } from "@/components/ui/no-value";
import { Grid } from "@/components/ui/layout/grid";
import { createElement, useEffect, useRef, useState, type ReactNode } from "react";
import { CaretDownIcon, SidebarSimpleIcon, type Icon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { SidePanelSheet, useRoomBeside } from "@/components/ui/side-panel";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  StatusPanelColumn,
  StatusPanelProperties,
  StatusPanelProperty,
  StatusPanelTitle,
} from "@/components/ui/status-panel";
import { Text, Title } from "@/components/ui/typography";
import { useIsPhone } from "@/components/ui/use-is-phone";
import { cn } from "@/lib/primitives/cn";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

import {
  defaultRenderError,
  type JobDetailBackLinkRenderer,
  type JobDetailErrorRenderer,
} from "./job-detail-shared";
import { JobDetailSkeleton } from "./job-detail-skeleton";
import { jobPropertiesGroupMessages } from "@/packages/jobs/completing-jobs/job-properties-group.messages";
import { JobInspectorHost } from "@/packages/jobs/following-jobs/job-inspector-host";
import { jobDetailViewMessages as messages } from "./job-detail-view.messages";

export type JobDetailViewMetric = {
  id: string;
  icon: Icon;
  label: ReactNode;
};

export type JobDetailViewProperty = {
  id?: string;
  icon: Icon;
  label: string;
  value: ReactNode;
};

// Run details render beside the task on wide screens and beside the selected event otherwise.
function MetricItem({ icon, label }: Omit<JobDetailViewMetric, "id">) {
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
  if (!framed) {
    return (
      <StatusPanelProperty icon={icon} label={label}>
        {value ?? <NoValue />}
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
        {value ?? <NoValue />}
      </dd>
    </div>
  );
}

function PropertyList({
  framed,
  properties,
  continued = false,
}: {
  framed: boolean;
  properties: JobDetailViewProperty[];
  /** Follows another list, so it needs no space for a heading above it. */
  continued?: boolean;
}) {
  const rows = properties.map((property) => (
    <CompactPropertyRow key={property.label} framed={framed} {...property} />
  ));
  if (framed) return <dl className={cn(!continued && "mt-3")}>{rows}</dl>;
  return (
    <StatusPanelProperties phoneLayout="pills" continued={continued}>
      {rows}
    </StatusPanelProperties>
  );
}

function PropertiesCard({
  framed: framedOnComputer = true,
  properties,
  secondaryProperties = [],
}: {
  /** Off under a status panel, whose groups have no frames either. */
  framed?: boolean;
  properties: JobDetailViewProperty[];
  secondaryProperties?: JobDetailViewProperty[];
}) {
  const [showMore, setShowMore] = useState(false);
  const isPhone = useIsPhone();
  const framed = framedOnComputer && !isPhone;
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
        <StatusPanelTitle phoneHidden>
          <FormattedMessage {...messages.detailsHeading} />
        </StatusPanelTitle>
      )}
      {hasSecondary ? (
        <Collapsible open={showMore} onOpenChange={setShowMore}>
          <PropertyList framed={framed} properties={properties} />
          {/* A list of its own, because a `dl` can't hold a wrapper around several rows. */}
          <CollapsibleContent>
            <PropertyList framed={framed} properties={secondaryProperties} continued />
          </CollapsibleContent>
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
        <PropertyList framed={framed} properties={properties} />
      )}
    </Box>
  );
}

/** The frame of a job's page: its title and buttons, the work itself, and its details beside it. */
export function JobDetailView({
  error,
  headerActions,
  headerDone,
  headerNotice,
  isLoading,
  jobId,
  metrics = [],
  people,
  properties,
  renderBackLink,
  renderError = defaultRenderError,
  renderMain,
  secondaryProperties = [],
  statusPanel,
  title,
}: {
  error?: unknown;
  headerActions?: ReactNode;
  /** The `markAt()` of `useDoneMark`, for what the header's buttons did. */
  headerDone?: ReactNode;
  /** What the header's buttons could not do, shown under them. */
  headerNotice?: ReactNode;
  isLoading: boolean;
  /** Stands in for a missing title. */
  jobId: string;
  metrics?: JobDetailViewMetric[];
  /** Who else has the job open: `HereToo`, after the facts under the title. Null for nobody. */
  people?: ReactNode;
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
  const intl = useIntl();
  const isPhone = useIsPhone();
  const room = useRoomBeside();
  const [factsOpen, setFactsOpen] = useState(false);

  if (isLoading) {
    return <JobDetailSkeleton />;
  }

  const work = (
    <JobInspectorHost.Provider key="work" value={inspectorHost}>
      <Rows spacing="3u" minWidth="0">
        {renderMain?.()}
      </Rows>
    </JobInspectorHost.Provider>
  );
  const facts = (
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
          <PropertiesCard properties={properties} secondaryProperties={secondaryProperties} />
          <div ref={host} className="empty:hidden" />
        </>
      )}
    </Rows>
  );
  // Between a phone and a computer there is no room beside the work, and too much to put above it.
  const slidesOver = !room && !isPhone;
  // The padding is room for the panel's controls, which reach 8px past its text.
  const factsColumn = (
    <aside
      key="facts"
      className="flex min-w-0 flex-col xl:sticky xl:top-5 xl:self-start xl:max-h-[calc(100dvh-2.5rem)]"
    >
      <ScrollArea bleed={isPhone ? undefined : "1u"}>{facts}</ScrollArea>
    </aside>
  );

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
          {renderBackLink?.({ children: intl.formatMessage(messages.jobsBackLink) })}
          {typeof title === "string" || title == null ? (
            <Title tagName="h1" typographyRole="page-title" breakBehavior="word">
              {title ?? jobId}
            </Title>
          ) : (
            title
          )}
          {metrics.length > 0 || people ? (
            <Box paddingTop="1u">
              <Row spacing="3u" spacingY="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                {metrics.map((metric) => (
                  <MetricItem key={metric.id} icon={metric.icon} label={metric.label} />
                ))}
                {people}
              </Row>
            </Box>
          ) : null}
        </Box>
        {headerActions || slidesOver ? (
          <Box
            position="relative"
            display="flex"
            flexWrap="wrap"
            flexSize="fixed"
            alignY="center"
            spacing="1u"
          >
            {slidesOver && !error ? (
              <Button size="sm" variant="outline" onClick={() => setFactsOpen(true)}>
                <SidebarSimpleIcon className="-scale-x-100 rtl:scale-x-100" />
                <FormattedMessage {...messages.detailsHeading} />
              </Button>
            ) : null}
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
          {isPhone ? [factsColumn, work] : slidesOver ? work : [work, factsColumn]}
        </Grid>
      ) : null}
      {slidesOver && !error ? (
        <SidePanelSheet
          label={intl.formatMessage(messages.detailsHeading)}
          open={factsOpen}
          onClose={() => setFactsOpen(false)}
        >
          {facts}
        </SidePanelSheet>
      ) : null}
    </Box>
  );
}
