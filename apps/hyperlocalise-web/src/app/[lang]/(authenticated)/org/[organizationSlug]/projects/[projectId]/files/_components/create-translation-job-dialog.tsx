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
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DatabaseIcon, ProhibitIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { useJobModel } from "@/components/model-picker/use-job-model";
import { PretranslationOptions } from "@/components/projects/pretranslation-options";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { Spinner } from "@/components/ui/spinner";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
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

import { createTranslationJobDialogMessages as messages } from "./create-translation-job-dialog.messages";

/** What fills a string before the agent translates it. */
type Pretranslation = "project" | "job" | "none";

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

  // The file can't be translated at all, whatever people choose here.
  const fileProblem = !storedFileId
    ? intl.formatMessage(messages.uploadSourceRequired)
    : !fileFormat
      ? intl.formatMessage(messages.unsupportedFormat)
      : null;
  const noTargetLocales = targetLocales.length === 0;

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
    enabled: open && !noTargetLocales && !fileProblem,
    jobs: fileInput ? [{ type: "file", fileInput }] : [],
    value: model,
    onChange: setModel,
    showCaret: true,
    disabled: createJob.isPending,
  });

  const pretranslationHelp = {
    project: messages.pretranslationProjectHelp,
    job: messages.pretranslationOverrideDescription,
    none: messages.forceUntranslatedDescription,
  }[pretranslation];

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (next || !createJob.isPending) onOpenChange(next);
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      errors={[jobModel.error]}
      failure={failure.notice}
      note={
        noTargetLocales || fileProblem ? null : selectedLocales.length === 0 ? (
          <FormattedMessage {...messages.localesRequired} />
        ) : (
          jobModel.cost
        )
      }
      submitLabel={<FormattedMessage {...messages.submit} />}
      submitIcon={<UnicornIcon data-icon="inline-start" />}
      submitDisabled={!fileInput}
      closeOnly={
        noTargetLocales || fileProblem ? <FormattedMessage {...messages.close} /> : undefined
      }
      pending={createJob.isPending}
      onSubmit={() => createJob.mutate()}
    >
      <OptionRow label={<FormattedMessage {...messages.fileLabel} />} error={fileProblem}>
        <Box
          tagName="span"
          display="inline-flex"
          alignY="center"
          spacing="1u"
          minWidth="0"
          paddingStart="1u"
        >
          {file ? <FileKindIcon path={file.sourcePath} size="small" /> : null}
          <MiddleCutText>{file?.sourcePath ?? intl.formatMessage(messages.thisFile)}</MiddleCutText>
        </Box>
      </OptionRow>
      <OptionRow
        label={<FormattedMessage {...messages.targetLocalesLabel} />}
        error={noTargetLocales ? intl.formatMessage(messages.noTargetLocales) : null}
      >
        <LocalesMenu
          showCaret
          name={intl.formatMessage(messages.targetLocalesLabel)}
          placeholder={intl.formatMessage(messages.localesPlaceholder)}
          locales={targetLocales}
          sourceLocale={sourceLocale}
          value={selectedLocales}
          onValueChange={setSelectedLocales}
          disabled={noTargetLocales || createJob.isPending}
        />
      </OptionRow>
      {noTargetLocales || fileProblem ? null : (
        <>
          <OptionRow label={<FormattedMessage {...messages.modelLabel} />}>
            {jobModel.property}
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...messages.pretranslationLabel} />}
            help={<FormattedMessage {...pretranslationHelp} />}
          >
            <OptionSelect<Pretranslation>
              label={intl.formatMessage(messages.pretranslationLabel)}
              value={pretranslation}
              options={[
                {
                  value: "project",
                  label: intl.formatMessage(messages.pretranslationProject),
                  icon: <DatabaseIcon />,
                },
                {
                  value: "job",
                  label: intl.formatMessage(messages.pretranslationOverride),
                  icon: <SlidersHorizontalIcon />,
                },
                {
                  value: "none",
                  label: intl.formatMessage(messages.forceUntranslated),
                  icon: <ProhibitIcon />,
                },
              ]}
              disabled={createJob.isPending}
              onValueChange={(next) => {
                setPretranslation(next);
                if (next !== "job") setPretranslationOverride({});
              }}
            />
          </OptionRow>
          {pretranslation !== "job" ? null : projectSettingsQuery.isLoading ? (
            <Spinner />
          ) : (
            <PretranslationOptions
              value={jobPretranslation}
              disabled={createJob.isPending}
              hideExactMatchApproval={projectSettingsQuery.data?.canManage !== true}
              onChange={(change) =>
                setPretranslationOverride((current) => ({ ...current, ...change }))
              }
            />
          )}
          {jobModel.note}
        </>
      )}
    </FormDialog>
  );
}
