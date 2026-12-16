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
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import {
  translatedByJobLabel,
  type TranslatedByJob,
} from "@/components/content-editor/queue/use-content-editor-translated-by-options";
import { bandLabel } from "@/components/reports/report-format";
import { DownloadCsvButton } from "@/components/reports/report-section";
import { useTaskReport, useReportCsv } from "@/components/reports/reports-queries";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { MATCH_BUCKETS } from "@/lib/reporting/word-analysis";
import type { MemoryProject } from "@/lib/go-svc/go-svc-client.types";

export function TmMatchAnalysis({
  organizationSlug,
  projects,
}: {
  organizationSlug: string;
  projects: MemoryProject[];
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const [project, setProject] = useState("");
  const [job, setJob] = useState("");
  const [locale, setLocale] = useState("");
  const projectId =
    projects.find((item) => item.projectId === project)?.projectId ?? projects[0]?.projectId ?? "";
  const jobs = useQuery({
    queryKey: ["memory-analysis-jobs", organizationSlug, projectId],
    enabled: !!projectId && !loading,
    queryFn: async ({ signal }) =>
      (
        await client.job.listProject<TranslatedByJob>(
          organizationSlug,
          projectId,
          { kind: "translation", limit: 50 },
          { signal },
        )
      ).jobs,
  });
  const jobId = jobs.data?.find((item) => item.id === job)?.id ?? jobs.data?.[0]?.id ?? "";
  const view = { unit: "words", step: "translation", rateCard: null } as const;
  const report = useTaskReport(organizationSlug, jobId, view, !!jobId);
  const strings = useTaskReport(organizationSlug, jobId, { ...view, unit: "strings" }, !!jobId);
  const csv = useReportCsv(organizationSlug);
  const rows = report.data?.words?.rows.filter((row) => row.step === "translation") ?? [];
  const selected = rows.find((row) => row.targetLocale === locale) ?? rows[0];
  const segments = strings.data?.words?.rows.find(
    (row) => row.step === "translation" && row.targetLocale === selected?.targetLocale,
  );
  return (
    <section className="grid min-w-0 gap-5">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">
          <FormattedMessage
            defaultMessage="Match analysis"
            id="MViKZ+ox5y"
            description="Task analysis heading"
          />
        </h2>
        <p className="text-sm text-muted-foreground">
          <FormattedMessage
            defaultMessage="Compare match bands across languages for a recent translation task. The report includes all memories used by the task."
            id="eZ/qUVk7TP"
            description="Task report scope"
          />
        </p>
      </div>
      {!projects.length ? (
        <p>
          <FormattedMessage
            defaultMessage="Assign a project to view its translation tasks."
            id="M/wZ9xmfZ/"
            description="Analysis without projects"
          />
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-4 text-sm [&_select]:h-10 [&_select]:max-w-full [&_select]:rounded-xl [&_select]:border [&_select]:bg-background [&_select]:px-3">
            <label className="grid min-w-0 gap-1.5">
              <FormattedMessage
                defaultMessage="Project"
                id="YgKrnGBigt"
                description="Project for match analysis"
              />
              <select
                value={projectId}
                onChange={(event) => {
                  setProject(event.target.value);
                  setJob("");
                  setLocale("");
                }}
              >
                {projects.map((item) => (
                  <option value={item.projectId} key={item.projectId}>
                    {item.projectName}
                  </option>
                ))}
              </select>
            </label>
            {jobId && (
              <label className="grid min-w-0 gap-1.5">
                <FormattedMessage
                  defaultMessage="Translation task"
                  id="pW7n3JDJVm"
                  description="Task for match analysis"
                />
                <select value={jobId} onChange={(event) => setJob(event.target.value)}>
                  {jobs.data?.map((item) => (
                    <option key={item.id} value={item.id}>
                      {translatedByJobLabel(item, intl)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {jobs.isError || report.isError || strings.isError ? (
            <p role="alert">
              <FormattedMessage
                defaultMessage="Could not load match analysis."
                id="LcJc85gQBG"
                description="Analysis error"
              />
            </p>
          ) : jobs.isPending || report.isFetching || strings.isFetching ? (
            <p role="status">
              <FormattedMessage
                defaultMessage="Loading analysis…"
                id="iWGl3lIN8m"
                description="Analysis loading"
              />
            </p>
          ) : !jobId || !selected ? (
            <p>
              <FormattedMessage
                defaultMessage="No match data available for this selection."
                id="u7imweSrSH"
                description="Missing task analysis"
              />
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {rows.map((row) => (
                  <button
                    key={row.targetLocale}
                    type="button"
                    aria-pressed={row === selected}
                    onClick={() => setLocale(row.targetLocale)}
                    className="rounded-lg border px-4 py-2 text-sm aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:text-primary"
                  >
                    {row.targetLocale} ·{" "}
                    <FormattedMessage
                      defaultMessage="{count, plural, one {# word} other {# words}}"
                      id="DZAYZLhWdO"
                      values={{ count: row.total }}
                      description="Task word count"
                    />
                  </button>
                ))}
              </div>
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full text-end text-sm tabular-nums [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="text-start">
                        <FormattedMessage
                          defaultMessage="Match band"
                          id="Caiwr5h0lV"
                          description="Match score range"
                        />
                      </th>
                      <th>
                        <FormattedMessage
                          defaultMessage="Strings"
                          id="dquABQ7PM8"
                          description="String count"
                        />
                      </th>
                      <th>
                        <FormattedMessage
                          defaultMessage="Words"
                          id="bAkVRL0v22"
                          description="Word count"
                        />
                      </th>
                      <th>
                        <FormattedMessage
                          defaultMessage="Share"
                          id="CtV9RBDAHc"
                          description="Share of words"
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {MATCH_BUCKETS.map((bucket) => {
                      const count = selected.bands[bucket] ?? 0;
                      return (
                        <tr key={bucket} className="border-t">
                          <td className="text-start">{bandLabel(intl, bucket)}</td>
                          <td>{segments ? intl.formatNumber(segments.bands[bucket] ?? 0) : "—"}</td>
                          <td>{intl.formatNumber(count)}</td>
                          <td>
                            {selected.total
                              ? intl.formatNumber(count / selected.total, { style: "percent" })
                              : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div>
                <DownloadCsvButton download={() => csv.taskReport(jobId, view)} />
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
