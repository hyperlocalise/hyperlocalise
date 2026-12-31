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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { buildOrganizationPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import { buttonVariants } from "@/components/ui/button";
import {
  buildReportsHref,
  DEFAULT_REPORTS_STATE,
} from "@/packages/reports/filtering-reports/reports-url-state";
import type { ReportSettings } from "@/packages/reports/filtering-reports/report-settings";
import type { ReportStep, ReportUnit } from "@/packages/reports/measuring-work/report-units";
import { analysisOutcome } from "@/packages/reports/reporting-on-tasks/task-analysis";
import type { ReportedTask } from "@/packages/reports/reporting-on-tasks/task-figures";
import { TaskReport } from "@/packages/reports/reporting-on-tasks/task-report";

import {
  isRefusedRead,
  reportsQueryKey,
  useReportCsv,
  useReportSettings,
  useTaskAnalysis,
  useTaskReport,
} from "./reports-queries";
import { WorkspaceTaskPricingDialog } from "./workspace-pricing-dialogs";
import { WorkspaceEditTimeDialog, WorkspaceLogTimeDialog } from "./workspace-time-dialogs";

/**
 * Where "Open in Reports" goes: the task's estimate for the roles that see money, otherwise its
 * word counts, on its project's Reports page (the workspace's for a task outside any project).
 */
function reportsHref(organizationSlug: string, task: ReportedTask, settings: ReportSettings) {
  const path = task.projectId
    ? buildProjectPath(organizationSlug, task.projectId, "reports")
    : buildOrganizationPath(organizationSlug, "reports");
  if (settings.financial)
    return buildReportsHref(path, { ...DEFAULT_REPORTS_STATE, tab: "estimate", jobIds: [task.id] });
  // Other roles see only their own time there; it is dated, so it covers the task's whole life,
  // from when Reports could see it.
  const created = task.createdAt.slice(0, 10);
  const from = settings.startedDay && settings.startedDay > created ? settings.startedDay : created;
  return buildReportsHref(path, {
    ...DEFAULT_REPORTS_STATE,
    tab: "time",
    jobId: task.id,
    range: "custom",
    from,
    to: settings.today,
  });
}

/** A task's own report, on its Report tab: its whole life, whatever the dates. */
export function WorkspaceTaskReport({
  organizationSlug,
  jobId,
  defaultStep = "translation",
}: {
  organizationSlug: string;
  jobId: string;
  /** The step the task is for: review on a proofread task, so the tab opens on its own work. */
  defaultStep?: ReportStep;
}) {
  const csv = useReportCsv(organizationSlug);
  const settings = useReportSettings(organizationSlug);
  const [unit, setUnit] = useState<ReportUnit>("words");
  const [step, setStep] = useState<ReportStep>(defaultStep);
  // Only the task's own card or its project budget's prices the task: a language neither has a
  // line for shows "No rate", never a guess from another card.
  const rateCard = null;
  // Whether the task's strings for the step are still being counted, or could not be. Looked at
  // again every few seconds while pending; when the count ends, the report is read again. Only
  // the roles that see the task's words see this.
  const analysis = useTaskAnalysis(organizationSlug, jobId, Boolean(settings.data?.financial));
  const state = analysis.data?.find((row) => row.step === step);
  const report = useTaskReport(
    organizationSlug,
    jobId,
    { unit, step, rateCard },
    Boolean(settings.data),
    // Counted, but not yet in the summary (a scheduled run held the project): read again in a
    // while, since the state will not change again to say when the strings have arrived.
    (last) =>
      state?.status === "done" &&
      last.words !== null &&
      analysisOutcome(last.words, step, state) === "counting",
  );
  const queryClient = useQueryClient();
  const status = state?.status;
  const previousStatus = useRef(status);
  useEffect(() => {
    if (previousStatus.current === "pending" && status !== undefined && status !== "pending")
      void queryClient.invalidateQueries({
        queryKey: reportsQueryKey(organizationSlug, "task-report", jobId),
      });
    previousStatus.current = status;
  }, [status, queryClient, organizationSlug, jobId]);
  const loaded = settings.data;
  return (
    <TaskReport
      report={{
        data: loaded && report.data,
        // Until settings load the report waits, which TanStack Query counts as pending too.
        isPending: loaded ? report.isPending : settings.isPending,
        isError: settings.isError || report.isError,
        error: report.error ?? settings.error,
        isRefused: isRefusedRead(report.error ?? settings.error),
        refetch: () => {
          if (settings.isError) void settings.refetch();
          if (report.isError) void report.refetch();
        },
      }}
      analysis={analysis.data}
      step={step}
      unit={unit}
      financial={Boolean(loaded?.financial)}
      reloading={report.isFetching || report.isError}
      onStepChange={setStep}
      onUnitChange={setUnit}
      onDownload={() => csv.taskReport(jobId, { unit, step, rateCard })}
      // A link, not a button: it goes to another page.
      renderReportsLink={(task, label) => (
        <OrgNavLink
          className={buttonVariants({ variant: "outline" })}
          href={loaded ? reportsHref(organizationSlug, task, loaded) : ""}
        >
          {label}
        </OrgNavLink>
      )}
      renderLogTimeDialog={({ task, ...dialog }) =>
        loaded ? (
          <WorkspaceLogTimeDialog
            organizationSlug={organizationSlug}
            settings={loaded}
            projectId={task.projectId}
            jobId={task.id}
            languages={task.targetLocales}
            step={task.kind === "proofread" ? "review" : "translation"}
            {...dialog}
          />
        ) : null
      }
      renderEditTimeDialog={(dialog) =>
        loaded ? (
          <WorkspaceEditTimeDialog
            organizationSlug={organizationSlug}
            today={loaded.today}
            {...dialog}
          />
        ) : null
      }
      renderPricingDialog={(dialog) => (
        <WorkspaceTaskPricingDialog
          organizationSlug={organizationSlug}
          jobId={jobId}
          rateCardNames={loaded?.rateCardNames ?? []}
          {...dialog}
        />
      )}
    />
  );
}
