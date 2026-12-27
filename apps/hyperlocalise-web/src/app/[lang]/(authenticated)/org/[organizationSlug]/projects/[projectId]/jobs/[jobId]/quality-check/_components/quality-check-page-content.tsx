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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormattedMessage } from "react-intl";

import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { Text } from "@/components/ui/typography";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { qaMqmAnnotationBody } from "@/packages/qa/reviewing-findings/qa-mqm-error-form";
import { SampleChecker } from "@/packages/qa/checking-samples/sample-checker";
import { SampleStrings } from "@/packages/qa/checking-samples/sample-strings";
import { SampleScore } from "@/packages/qa/checking-samples/sample-text";

import { buildJobDetailHref } from "../../../../../../jobs/_components/jobs-view-helpers";
import { qualitySamplesQueryKey } from "../../_components/workspace-job-quality-check";
import { qualityCheckPageMessages as messages } from "./quality-check-page-content.messages";

/** Where a reviewer checks a sample, and where everyone reads its result. */
export function QualityCheckPageContent({
  organizationSlug,
  projectId,
  jobId,
}: {
  organizationSlug: string;
  projectId: string;
  /** The check's own job. */
  jobId: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const queryKey = ["quality-sample", organizationSlug, jobId] as const;
  const sampleQuery = useQuery({
    queryKey,
    queryFn: () => goSvcClient.job.qualitySample(organizationSlug, jobId),
    // The checking page reads the strings once, so it never opens on the ones of an earlier visit.
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const jobHref = (id: string) => buildJobDetailHref(organizationSlug, projectId, id) ?? "";

  useAppShellBreadcrumbAppend({
    id: "quality-check",
    label: sampleQuery.data?.sample.checkedJobTitle,
    href: sampleQuery.data ? jobHref(sampleQuery.data.sample.checkedJobId) : undefined,
  });

  if (sampleQuery.isPending) return <PageShell />;
  if (!sampleQuery.data) {
    return (
      <PageShell>
        <LoadError
          title={<FormattedMessage {...messages.loadFailed} />}
          retrying={sampleQuery.isFetching}
          onRetry={() => void sampleQuery.refetch()}
        />
      </PageShell>
    );
  }

  const { sample, strings } = sampleQuery.data;
  const { sourceLocale, targetLocale } = sample;
  const finish = async () => {
    await goSvcClient.job.finishQualitySample(organizationSlug, jobId);
    await Promise.all(
      [
        queryKey,
        qualitySamplesQueryKey(organizationSlug),
        ["job", organizationSlug, projectId, jobId],
        ["jobs", organizationSlug],
      ].map((key) => queryClient.invalidateQueries({ queryKey: key })),
    );
  };

  if (sample.canCheck) {
    return (
      <PageShell>
        <SampleChecker
          sourceLocale={sourceLocale}
          targetLocale={targetLocale}
          strings={strings}
          rules={sample}
          onClose={() => router.push(jobHref(jobId))}
          onChecked={(stringId) =>
            withGoSvcErrorReason(
              goSvcClient.job.checkSampleString(organizationSlug, jobId, stringId),
            )
          }
          onMark={(stringId, values) =>
            withGoSvcErrorReason(
              goSvcClient.job.markSampleError(
                organizationSlug,
                jobId,
                stringId,
                qaMqmAnnotationBody(values),
              ),
            )
          }
          onUnmark={(_, errorId) =>
            withGoSvcErrorReason(
              goSvcClient.job.removeSampleError(organizationSlug, jobId, errorId),
            )
          }
          onFinish={() => withGoSvcErrorReason(finish())}
        />
      </PageShell>
    );
  }

  return (
    <PageShell spacing="3u">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.title} />}
        back={{
          label: <FormattedMessage {...messages.backToTask} />,
          link: <Link href={jobHref(sample.checkedJobId)} />,
        }}
      />
      {sample.status === "done" ? (
        <Rows spacing="3u">
          <SampleScore result={sample} />
          <SampleStrings
            strings={strings}
            sourceLocale={sourceLocale}
            targetLocale={targetLocale}
          />
        </Rows>
      ) : (
        <Text size="small">
          <FormattedMessage {...messages.notFinished} />
        </Text>
      )}
    </PageShell>
  );
}
