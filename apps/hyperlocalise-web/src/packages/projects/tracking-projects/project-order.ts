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
import type { IntlShape } from "react-intl";

import { sortRowsBy, type TableSortValue } from "@/components/ui/table-column-layout";
import { NO_CUSTOM_FIELD_VALUES } from "@/packages/custom-fields/defining-fields/custom-field";
import { sortByField } from "@/packages/custom-fields/listing-by-fields/field-list";
import type { FieldTableData } from "@/packages/custom-fields/listing-by-fields/field-table-view";

import type { ProjectListRow } from "./project-list";

/** What each column that is not a field sorts by. */
const SORT_VALUES: Record<string, (project: ProjectListRow) => TableSortValue> = {
  name: (project) => project.name,
  source: ({ source, externalProviderKind }) =>
    source === "native" ? source : externalProviderKind,
  languages: (project) => project.targetLocales.length,
  openJobs: (project) => project.openJobCount,
  due: (project) => timeOf(project.dueAt),
  updated: (project) => timeOf(project.lastActivityAt),
};

function timeOf(date: string | null | undefined) {
  const time = Date.parse(date ?? "");
  return Number.isNaN(time) ? null : time;
}

/** The projects in the order that people picked from a heading. */
export function sortProjects(
  projects: readonly ProjectListRow[],
  {
    fields,
    view: { sort },
  }: Pick<FieldTableData, "fields"> & {
    view: Pick<FieldTableData["view"], "sort">;
  },
  intl: IntlShape,
): readonly ProjectListRow[] {
  const valueOf = sort && SORT_VALUES[sort.fieldId];
  if (valueOf) return sortRowsBy(projects, valueOf, sort.descending, intl.locale);
  const rows = projects.map((project) => ({
    project,
    values: project.customFieldValues ?? NO_CUSTOM_FIELD_VALUES,
  }));
  return sortByField(rows, fields, sort, intl).map(({ project }) => project);
}
