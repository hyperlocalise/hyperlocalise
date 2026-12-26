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
import { ArrowDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Title, TypographyP } from "@/components/ui/typography";

import { JobBoard } from "./job-board";
import { JobList, type JobListSelection } from "./job-list";
import { jobsSectionMessages as messages } from "./jobs-section.messages";
import type { JobsView } from "./jobs-view-switch";
import type { JobLinkRenderer, TrackedJob } from "./tracked-job";

/** Says that the jobs didn't load, and why. */
export function JobsLoadError({ error }: { error: unknown }) {
  const intl = useIntl();

  return (
    <>
      <TypographyP tone="critical" size="small" weight="medium">
        <FormattedMessage {...messages.loadErrorTitle} />
      </TypographyP>
      <Box paddingTop="0.5u">
        <TypographyP size="small" tone="subtle">
          {error instanceof Error ? error.message : intl.formatMessage(messages.loadErrorFallback)}
        </TypographyP>
      </Box>
    </>
  );
}

function BoardHeader({ title, description }: { title: string; description?: string }) {
  return (
    <Rows spacing="0.5u">
      <TypographyP size="small" weight="medium" tone="content">
        {title}
      </TypographyP>
      {description ? (
        <TypographyP lineHeight="loose" size="small" tone="subtle">
          {description}
        </TypographyP>
      ) : null}
    </Rows>
  );
}

function ListHeader() {
  return (
    <Row spacing="0" alignX="spaceBetween" alignY="center">
      <Title tagName="h2" typographyRole="card-title">
        <FormattedMessage {...messages.allJobs} />
      </Title>
      <Row
        tagName="span"
        spacing="0.5u"
        alignY="center"
        textSize="small"
        textTone="subtle"
        width="auto"
      >
        <ArrowDownIcon aria-hidden className="size-4" />
        <FormattedMessage {...messages.lastUpdated} />
      </Row>
    </Row>
  );
}

/** There are no jobs at all, as opposed to none that match the filters. */
function NoJobs({ fromTms, locales }: { fromTms: boolean; locales?: readonly string[] }) {
  return (
    <Empty frame="dashed">
      <EmptyHeader>
        <EmptyScene scene="languages" locales={locales} />
        <EmptyTitle>
          <FormattedMessage {...(fromTms ? messages.emptyTmsTitle : messages.emptyTitle)} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage
            {...(fromTms ? messages.emptyTmsDescription : messages.emptyDescription)}
          />
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

/** The jobs of one source as a list or a board, or why there are none to show. */
export function JobsSection({
  title,
  description,
  view,
  jobs,
  newJobIds,
  now,
  fromTms = false,
  isLoading,
  isFiltered,
  error,
  showProject,
  locales,
  selection,
  selectionBar,
  renderJobLink,
}: {
  /** Shown above the board. The list has its own heading. */
  title: string;
  description?: string;
  view: JobsView;
  jobs: TrackedJob[];
  /** Jobs just created here, which flash once. */
  newJobIds?: ReadonlySet<string>;
  now?: number;
  /** The jobs come from the connected TMS. */
  fromTms?: boolean;
  isLoading: boolean;
  /** A search or filter narrows the jobs. */
  isFiltered: boolean;
  /** What to say when the jobs didn't load, such as `JobsLoadError`. */
  error?: ReactNode;
  showProject: boolean;
  /** The project's languages, for the picture when there are no jobs. */
  locales?: readonly string[];
  /** Only the list has checkboxes. */
  selection?: JobListSelection;
  /** Shown under the jobs while some are selected. */
  selectionBar?: ReactNode;
  renderJobLink: JobLinkRenderer;
}) {
  const intl = useIntl();
  const collection = {
    emptyLabel: intl.formatMessage(messages.noMatches),
    isLoading,
    jobs,
    newJobIds,
    now,
    renderJobLink,
    showProject,
  };

  return (
    <Rows spacing="1.5u">
      {view === "kanban" ? <BoardHeader title={title} description={description} /> : <ListHeader />}
      {error ? (
        <Box
          borderRadius="panel"
          border="standard"
          background="surface"
          paddingX="2u"
          paddingY="5u"
          textAlign="center"
        >
          {error}
        </Box>
      ) : !isLoading && jobs.length === 0 && !isFiltered ? (
        <NoJobs fromTms={fromTms} locales={locales} />
      ) : view === "kanban" ? (
        <JobBoard {...collection} />
      ) : (
        <JobList {...collection} selection={selection} />
      )}
      {selectionBar}
    </Rows>
  );
}
