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
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { useJobModel } from "@/components/model-picker/use-job-model";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { PretranslationOptions } from "@/packages/projects/setting-editor-behavior/pretranslation-options";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  DEFAULT_PRETRANSLATION_POLICY,
  type PretranslationOverride,
  type PretranslationPolicy,
} from "@/lib/projects/pretranslation-policy";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";
import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";
import {
  TranslateFileDialog,
  type Pretranslation,
} from "@/packages/files/translating-files/translate-file-dialog";
import { translateFileDialogMessages as messages } from "@/packages/files/translating-files/translate-file-dialog.messages";

type CreateTranslationJobDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  file: ProjectFileRecord | null;
  sourceLocale: string;
  targetLocales: string[];
  branch?: string | null;
  /** Called once a job is created, with the words to show where people started it. */
  onCreated?: (label: string) => void;
};

export function CreateTranslationJobDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  file,
  sourceLocale,
  targetLocales,
  branch,
  onCreated,
}: CreateTranslationJobDialogProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const failure = useFailureNotice();
  const { client: goSvcClient } = useGoSvcClient();
  const [selectedLocales, setSelectedLocales] = useState<string[]>(targetLocales);
  const [pretranslation, setPretranslation] = useState<Pretranslation>("project");
  const [pretranslationOverride, setPretranslationOverride] = useState<PretranslationOverride>({});
  // The project's settings, shared with the project settings page's query.
  const projectSettingsQuery = useQuery({
    queryKey: ["project-content-editor-behavior", organizationSlug, projectId],
    queryFn: async () =>
      (await goSvcClient.project.contentEditorBehavior(organizationSlug, projectId))
        .contentEditorBehavior,
    enabled: open && pretranslation === "job",
  });
  const projectPretranslation: PretranslationPolicy =
    projectSettingsQuery.data?.pretranslation ?? DEFAULT_PRETRANSLATION_POLICY;
  const jobPretranslation = { ...projectPretranslation, ...pretranslationOverride };

  const [model, setModel] = useState<ModelChoice | null>(null);
  const { clear: clearFailure } = failure;
  useEffect(() => {
    if (open) {
      setModel(null);
      setSelectedLocales(targetLocales);
      setPretranslation("project");
      setPretranslationOverride({});
      clearFailure();
    }
  }, [open, targetLocales, clearFailure]);

  const storedFileId = file?.storedFileId;
  const fileFormat = file ? inferSupportedTranslationFileFormat(file.sourcePath) : null;
  const fileInput =
    storedFileId && fileFormat && selectedLocales.length > 0
      ? {
          sourceFileId: storedFileId,
          fileFormat,
          sourceLocale,
          targetLocales: selectedLocales,
          ignoreTranslationMemory: pretranslation === "none",
          ...(pretranslation === "job" && Object.keys(pretranslationOverride).length > 0
            ? { pretranslation: pretranslationOverride }
            : {}),
          ...(branch?.trim() ? { branch: branch.trim() } : {}),
        }
      : null;

  const problem = !storedFileId ? "no_source_file" : !fileFormat ? "unsupported_format" : undefined;

  const createJob = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      if (!fileInput) return null;

      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].jobs.$post({
        param: { organizationSlug, projectId },
        json: {
          type: "file",
          assignToAgent: true,
          ...(model ? { model } : {}),
          ...jobModel.estimate,
          fileInput,
        },
      });

      if (!response.ok) {
        throw await readApiResponseError(response, intl.formatMessage(messages.createFailed));
      }

      const body = (await response.json()) as { job: { id: string } };
      return body.job.id;
    },
    onSuccess: async (jobId) => {
      if (!jobId) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["project-files", organizationSlug, projectId] }),
        queryClient.invalidateQueries({
          queryKey: ["project-overview-jobs", organizationSlug, projectId],
        }),
        queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] }),
      ]);
      onOpenChange(false);
      onCreated?.(intl.formatMessage(messages.createSuccess));
    },
    onError: (error) => failure.show(intl.formatMessage(messages.createFailed), error),
  });

  const jobModel = useJobModel({
    organizationSlug,
    projectId,
    enabled: open && targetLocales.length > 0 && !problem,
    jobs: fileInput ? [{ type: "file", fileInput }] : [],
    value: model,
    onChange: setModel,
    showCaret: true,
    disabled: createJob.isPending,
  });

  return (
    <TranslateFileDialog
      open={open}
      onOpenChange={onOpenChange}
      sourcePath={file?.sourcePath ?? null}
      problem={problem}
      sourceLocale={sourceLocale}
      targetLocales={targetLocales}
      selectedLocales={selectedLocales}
      onSelectedLocalesChange={setSelectedLocales}
      pretranslation={pretranslation}
      onPretranslationChange={(next) => {
        setPretranslation(next);
        if (next !== "job") setPretranslationOverride({});
      }}
      pretranslationOptions={
        projectSettingsQuery.isLoading ? (
          <LoadingRows rows={3} value flush />
        ) : (
          <PretranslationOptions
            value={jobPretranslation}
            disabled={createJob.isPending}
            hideExactMatchApproval={projectSettingsQuery.data?.canManage !== true}
            onChange={(change) =>
              setPretranslationOverride((current) => ({ ...current, ...change }))
            }
          />
        )
      }
      model={jobModel}
      creating={createJob.isPending}
      failure={failure.notice}
      onSubmit={() => createJob.mutate()}
    />
  );
}
