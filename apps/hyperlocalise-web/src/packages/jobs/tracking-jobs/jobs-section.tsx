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
import { LIST_PAGE_SIZE, ListEnd } from "@/components/ui/list-end";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import type { TableSort } from "@/components/ui/table-column-layout";
import { TypographyP } from "@/components/ui/typography";

import type { FieldTableData } from "@/packages/custom-fields/listing-by-fields/field-table-view";

import { JobBoard } from "./job-board";
import { JobList, type JobListSelection } from "./job-list";
import type { JobMenuEditing } from "./job-row-menu";
import { JobTable } from "./job-table";
import { jobsSectionMessages as messages } from "./jobs-section.messages";
import type { JobsView } from "./job-list-controls";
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
  nothingFound,
  error,
  showProject,
  locales,
  selection,
  selectionBar,
  editing,
  fields,
  notice,
  sort = null,
  onSortChange,
  downloadNotice,
  resetKey = "",
  more,
  renderJobLink,
}: {
  /** Shown above the board. */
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
  /** Set while a search or filters narrow the list, for when they leave no job. */
  nothingFound?: ReactNode;
  /** What to say when the jobs didn't load, such as `JobsLoadError`. */
  error?: ReactNode;
  showProject: boolean;
  /** The project's languages, for the picture when there are no jobs. */
  locales?: readonly string[];
  /** Only the list has checkboxes. */
  selection?: JobListSelection;
  /** Shown under the jobs while some are selected. */
  selectionBar?: ReactNode;
  /** What the menu of a job can change, for people who manage jobs. */
  editing?: (jobId: string) => JobMenuEditing | null;
  /** The workspace's own fields, which the table needs. */
  fields?: FieldTableData;
  /** Why a value of the table was not saved. */
  notice?: ReactNode;
  /** The column the list is sorted by. The table has its own in `fields`. */
  sort?: TableSort | null;
  /** Leave out for a list that can't be sorted. */
  onSortChange?: (sort: TableSort | null) => void;
  /** Why there is no file of the list. */
  downloadNotice?: ReactNode;
  /** Starts again at the first jobs when it changes, such as the search and the filters. */
  resetKey?: string;
  /** There are more jobs than the ones given here. */
  more?: {
    /** Gets the rest. Leave it out when that can't be done in this order. */
    onLoad?: () => void;
    isLoading: boolean;
  };
  renderJobLink: JobLinkRenderer;
}) {
  const table = view === "table" && fields ? fields : null;
  const [limit, setLimit] = useState({ resetKey, count: LIST_PAGE_SIZE });
  const shown = Math.min(limit.resetKey === resetKey ? limit.count : LIST_PAGE_SIZE, jobs.length);
  const isWaitingForMore = more?.isLoading && shown === jobs.length;
  const showMore = () => {
    setLimit({ resetKey, count: shown + LIST_PAGE_SIZE });
    // One step ahead, so the next press finds the jobs here.
    if (shown + LIST_PAGE_SIZE >= jobs.length) more?.onLoad?.();
  };
  const collection = {
    emptyLabel: nothingFound,
    isLoading,
    jobs,
    newJobIds,
    now,
    renderJobLink,
    showProject,
    editing,
  };

  return (
    <Rows spacing="1.5u">
      {view === "kanban" ? <BoardHeader title={title} description={description} /> : null}
      {table ? notice : null}
      {view === "kanban" ? null : downloadNotice}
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
      ) : !isLoading && jobs.length === 0 && !nothingFound ? (
        <NoJobs fromTms={fromTms} locales={locales} />
      ) : view === "kanban" ? (
        <JobBoard {...collection} />
      ) : table ? (
        <JobTable {...collection} fields={table} selection={selection} limit={shown} />
      ) : (
        <JobList
          {...collection}
          showNumbers={!fromTms}
          selection={selection}
          sort={sort}
          onSortChange={onSortChange}
          limit={shown}
        />
      )}
      {view === "kanban" || isLoading || error ? null : (
        <ListEnd
          things="jobs"
          shown={shown}
          total={more ? null : jobs.length}
          onShowMore={shown < jobs.length || more?.onLoad ? showMore : undefined}
          isCapped={more !== undefined}
          isLoadingMore={isWaitingForMore}
        />
      )}
      {selectionBar}
    </Rows>
  );
}
