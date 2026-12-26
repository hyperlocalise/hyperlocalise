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
"use client";

import { type ReactNode, useRef } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Text } from "@/components/ui/typography";
import { ViewToolbarActiveFilters, ViewToolbarFilterMenu } from "@/components/ui/view-toolbar";

import type { ReportWeekStart } from "@/packages/reports/measuring-work/report-units";
import { ReportsDateRange } from "./reports-date-range";
import { reportsFiltersMessages as messages } from "./reports-filters.messages";
import {
  chosenRateCard,
  TAB_FILTERS,
  useReportsFilters,
  type ReportsFilterField,
} from "./use-reports-filters";

/** A report's filters: the Filter menu, its dates and rate cards, and the filters that are on. */
export function ReportsFilterBar({
  tab,
  state,
  settings,
  fixedProjectId,
  taskSearch,
  chosenTask,
  people,
  tasksPicker,
  weekStart,
  onChange,
  onOpenRates,
  leading,
}: Omit<Parameters<typeof useReportsFilters>[0], "fixedProjectId"> & {
  /** On a project's own Reports page the project is fixed and its filter hidden. */
  fixedProjectId?: string;
  /** Chooses the tasks an estimate is for (`TasksPicker`), on the reports that take several. */
  tasksPicker: ReactNode;
  /** The day the reports' weeks start on; Monday when left out. */
  weekStart?: ReportWeekStart;
  onOpenRates: () => void;
  /** Shown first in the bar: the tab's own reports to switch between. */
  leading?: ReactNode;
}) {
  const intl = useIntl();
  const uses = TAB_FILTERS[tab];
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const rateCard = chosenRateCard(state, settings);
  const { categories, selectedValues, activeFilters, onToggleValue, clear, taskLookupError } =
    useReportsFilters({
      tab,
      state,
      settings,
      fixedProjectId,
      taskSearch,
      chosenTask,
      people,
      onChange,
    });

  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        {leading}
        <Row
          spacing="1u"
          pushToEnd
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          {categories.length ? (
            <ViewToolbarFilterMenu<ReportsFilterField>
              categories={categories}
              selectedValues={selectedValues}
              onToggleValue={onToggleValue}
              activeCount={activeFilters.length}
              buttonRef={filterButtonRef}
            />
          ) : null}
          {uses.dates ? (
            <ReportsDateRange
              state={state}
              settings={settings}
              weekStart={weekStart}
              onChange={onChange}
            />
          ) : null}
          {uses.rateCard ? (
            <>
              {/* Only the default: a task's own card, or its budget's, is named on its row. */}
              <Text size="xsmall" tone="subtle" minWidth="0" breakBehavior="anywhere">
                {rateCard
                  ? intl.formatMessage(messages.defaultRateCard, { card: rateCard })
                  : intl.formatMessage(messages.noRateCards)}
              </Text>
              <Button variant="pill" size="compact" onClick={onOpenRates}>
                {intl.formatMessage(settings.canManage ? messages.manageRates : messages.viewRates)}
              </Button>
            </>
          ) : null}
        </Row>
      </Row>
      {uses.task === "many" ? tasksPicker : null}
      <ViewToolbarActiveFilters<ReportsFilterField>
        filters={activeFilters}
        categories={categories}
        selectedValues={selectedValues}
        onToggleValue={onToggleValue}
        onRemove={(field) => clear([field])}
        filterButtonRef={filterButtonRef}
        onClearAll={() => clear(activeFilters.map(({ field }) => field))}
        variant="page"
      />
      {taskLookupError ? (
        <LoadError size="compact" title={taskLookupError.title} onRetry={taskLookupError.onRetry} />
      ) : null}
    </Rows>
  );
}
