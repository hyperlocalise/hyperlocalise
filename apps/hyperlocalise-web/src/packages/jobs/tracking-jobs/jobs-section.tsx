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
import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import type { TableSort } from "@/components/ui/table-column-layout";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Title, TypographyP } from "@/components/ui/typography";

import { FieldTableMenus } from "@/packages/custom-fields/listing-by-fields/field-table-menus";
import type { FieldTableData } from "@/packages/custom-fields/listing-by-fields/field-table-view";

import { JobBoard } from "./job-board";
import { JobList, useJobListColumns, useJobListLayout, type JobListSelection } from "./job-list";
import type { JobMenuEditing } from "./job-row-menu";
import { JobTable, useJobTableColumns } from "./job-table";
import { jobsSectionMessages as messages } from "./jobs-section.messages";
import { JobsDownloadMenu, type JobsDownload } from "./jobs-download";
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

function TableTitle({
  fields,
  showProject,
  download,
}: {
  fields: FieldTableData;
  showProject: boolean;
  download: ReactNode;
}) {
  const columns = useJobTableColumns({ showProject });
  return (
    <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
      <Title tagName="h2" typographyRole="card-title">
        <FormattedMessage {...messages.allJobs} />
      </Title>
      <Row spacing="0.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        <FieldTableMenus columns={columns} data={fields} />
        {download}
      </Row>
    </Row>
  );
}

function ListHeader({
  showProject,
  showNumbers,
  sort,
  download,
}: {
  showProject: boolean;
  showNumbers: boolean;
  sort: TableSort | null;
  download: ReactNode;
}) {
  const columns = useJobListColumns({ showProject, showNumbers });
  const table = useJobListLayout();
  const sortedBy = sort && columns.find(({ id }) => id === sort.columnId);
  const SortIcon = sortedBy && !sort.descending ? ArrowUpIcon : ArrowDownIcon;
  return (
    <Row spacing="0" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
      <Title tagName="h2" typographyRole="card-title">
        <FormattedMessage {...messages.allJobs} />
      </Title>
      <Row
        spacing="1u"
        alignX="end"
        alignY="center"
        wrap="wrap"
        width="auto"
        constrainChildren={false}
      >
        {/* On wider screens the heading of the column has the arrow. */}
        <Box hideAbove="small">
          <Row
            tagName="span"
            spacing="0.5u"
            alignY="center"
            textSize="small"
            textTone="subtle"
            width="auto"
          >
            <SortIcon aria-hidden className="size-4" />
            {sortedBy ? sortedBy.label : <FormattedMessage {...messages.lastUpdated} />}
          </Row>
        </Box>
        {/* On phones the rows have no columns. */}
        <Box hideBelow="small">
          <TableColumnsMenu columns={columns} table={table} />
        </Box>
        {download}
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
  download,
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
  /** The shown list as a file. The board has no columns, so it offers none. */
  download?: JobsDownload;
  renderJobLink: JobLinkRenderer;
}) {
  const table = view === "table" && fields ? fields : null;
  const downloadMenu = download ? (
    <JobsDownloadMenu
      download={download}
      disabled={isLoading || Boolean(error) || jobs.length === 0}
      size={table ? "sm" : "compact"}
    />
  ) : null;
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
      {view === "kanban" ? (
        <BoardHeader title={title} description={description} />
      ) : table ? (
        <TableTitle fields={table} showProject={showProject} download={downloadMenu} />
      ) : (
        <ListHeader
          showProject={showProject}
          showNumbers={!fromTms}
          sort={sort}
          download={downloadMenu}
        />
      )}
      {table ? notice : null}
      {view === "kanban" ? null : download?.notice}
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
        <JobTable {...collection} fields={table} selection={selection} />
      ) : (
        <JobList
          {...collection}
          showNumbers={!fromTms}
          selection={selection}
          sort={sort}
          onSortChange={onSortChange}
        />
      )}
      {selectionBar}
    </Rows>
  );
}
