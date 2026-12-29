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
import { KanbanIcon, ListIcon, TableIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { ViewToolbarDisplayMenu } from "@/components/ui/view-toolbar";
import { FieldTableMenus } from "@/packages/custom-fields/listing-by-fields/field-table-menus";
import type { FieldTableData } from "@/packages/custom-fields/listing-by-fields/field-table-view";

import { useJobListColumns, useJobListLayout } from "./job-list";
import { jobListControlsMessages as messages } from "./job-list-controls.messages";
import { useJobTableColumns } from "./job-table";
import { JobsDownloadMenu, type JobsDownload } from "./jobs-download";

/** Rows by day, a board with a column for each status, or a table with the workspace's fields. */
export type JobsView = "row" | "kanban" | "table";

const VIEWS = [
  { id: "row", icon: <ListIcon aria-hidden />, message: messages.viewModeRow },
  { id: "kanban", icon: <KanbanIcon aria-hidden />, message: messages.viewModeBoard },
  { id: "table", icon: <TableIcon aria-hidden />, message: messages.viewModeTable },
] as const;

type Layouts = {
  layouts: { id: JobsView; label: string; icon: ReactNode }[];
  layout: JobsView;
  onLayoutChange: (view: JobsView) => void;
};

/** How the jobs show, which columns they have, and the list as a file. For a `JobToolbar`. */
export function JobListControls({
  view,
  views,
  onViewChange,
  fields,
  showProject,
  showNumbers,
  download,
  isEmpty,
}: {
  view: JobsView;
  /** The ones this list has, in any order. */
  views: readonly JobsView[];
  onViewChange: (view: JobsView) => void;
  /** The workspace's own fields, which the table needs. */
  fields?: FieldTableData;
  showProject: boolean;
  /** Off for the jobs of a TMS, whose words and comments we don't have. */
  showNumbers: boolean;
  /** The shown list as a file. The board has no columns, so it offers none. */
  download?: JobsDownload;
  /** There is nothing to download. */
  isEmpty: boolean;
}) {
  const intl = useIntl();
  const layouts: Layouts | undefined =
    views.length > 1
      ? {
          layouts: VIEWS.filter(({ id }) => views.includes(id)).map(({ id, icon, message }) => ({
            id,
            icon,
            label: intl.formatMessage(message),
          })),
          layout: view,
          onLayoutChange: onViewChange,
        }
      : undefined;
  return (
    <>
      {view === "table" && fields ? (
        <TableControls fields={fields} showProject={showProject} layouts={layouts} />
      ) : (
        <>
          {layouts ? <ViewToolbarDisplayMenu<JobsView> {...layouts} /> : null}
          {view === "kanban" ? null : (
            <ListColumns showProject={showProject} showNumbers={showNumbers} />
          )}
        </>
      )}
      {download && view !== "kanban" ? (
        <JobsDownloadMenu download={download} disabled={isEmpty} />
      ) : null}
    </>
  );
}

function TableControls({
  fields,
  showProject,
  layouts,
}: {
  fields: FieldTableData;
  showProject: boolean;
  layouts?: Layouts;
}) {
  const columns = useJobTableColumns({ showProject });
  return <FieldTableMenus columns={columns} data={fields} layouts={layouts} />;
}

function ListColumns({ showProject, showNumbers }: { showProject: boolean; showNumbers: boolean }) {
  const columns = useJobListColumns({ showProject, showNumbers });
  const table = useJobListLayout();
  return (
    // On phones the rows have no columns.
    <Box hideBelow="small">
      <TableColumnsMenu columns={columns} table={table} />
    </Box>
  );
}
