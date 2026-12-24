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
import {
  FileHtmlIcon,
  FileMdIcon,
  FloppyDiskIcon,
  ProhibitIcon,
  SlidersHorizontalIcon,
  TextAlignLeftIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { SrxEditor } from "@/components/srx-editor/srx-editor";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { readApiResponseError } from "@/lib/api-error";
import {
  createStarterSrxDocument,
  parseSrxXml,
  serializeSrxXml,
  type SrxDocumentModel,
  validateSrxDocument,
} from "@/lib/i18n/srx/srx-document";
import { SRX_CUSTOM_XML_PLACEHOLDER } from "@/lib/i18n/srx/srx-template-samples";

import { projectFileSegmentationDialogMessages as messages } from "./project-file-segmentation-dialog.messages";

/** How strings are split, in the order people choose from. */
const SPLIT_OPTIONS = [
  {
    value: "off",
    label: messages.off,
    note: messages.offNote,
    icon: <ProhibitIcon aria-hidden className="size-4 text-muted-foreground" />,
  },
  {
    value: "default",
    label: messages.templateDefault,
    note: messages.templateDefaultNote,
    icon: <TextAlignLeftIcon aria-hidden className="size-4 text-primary" />,
  },
  {
    value: "html",
    label: messages.templateHtml,
    note: messages.templateHtmlNote,
    icon: <FileHtmlIcon aria-hidden className="size-4 text-primary" />,
  },
  {
    value: "markdown",
    label: messages.templateMarkdown,
    note: messages.templateMarkdownNote,
    icon: <FileMdIcon aria-hidden className="size-4 text-primary" />,
  },
  {
    value: "custom",
    label: messages.custom,
    note: messages.customNote,
    icon: <SlidersHorizontalIcon aria-hidden className="size-4 text-primary" />,
  },
] as const;

type Split = (typeof SPLIT_OPTIONS)[number]["value"];

type SegmentationState = {
  enabled: boolean;
  useCustom: boolean;
  template: "default" | "html" | "markdown";
  customSrxModel: SrxDocumentModel;
  customXmlParseFailed: boolean;
  supportsSegmentation: boolean;
};

function resolveCustomSrxModel(xml: string | null | undefined): {
  model: SrxDocumentModel;
  parseFailed: boolean;
} {
  const source = xml?.trim() || SRX_CUSTOM_XML_PLACEHOLDER;
  const parsed = parseSrxXml(source);
  if (parsed.ok) {
    return { model: parsed.model, parseFailed: false };
  }
  const fallback = parseSrxXml(SRX_CUSTOM_XML_PLACEHOLDER);
  return {
    model: fallback.ok ? fallback.model : createStarterSrxDocument(),
    parseFailed: true,
  };
}

function segmentationApiPath(
  organizationSlug: string,
  projectId: string,
  sourcePath: string,
  branch?: string | null,
) {
  const params = new URLSearchParams({ sourcePath });
  if (branch?.trim()) {
    params.set("branch", branch.trim());
  }
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files/segmentation?${params}`;
}

function patchSegmentationPath(organizationSlug: string, projectId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files/segmentation`;
}

export function ProjectFileSegmentationDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourcePath,
  branch,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  branch?: string | null;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const failure = useFailureNotice();
  const [form, setForm] = useState<SegmentationState | null>(null);

  const settingsQuery = useQuery({
    queryKey: ["project-file-segmentation", organizationSlug, projectId, sourcePath, branch],
    enabled: open,
    queryFn: async () => {
      const response = await fetch(
        segmentationApiPath(organizationSlug, projectId, sourcePath, branch),
      );
      if (!response.ok) {
        throw await readApiResponseError(response, intl.formatMessage(messages.loadFailed));
      }
      const body = (await response.json()) as {
        segmentation: {
          enabled: boolean;
          template: "default" | "html" | "markdown" | "custom";
          customSrxXml: string | null;
          supportsSegmentation: boolean;
        };
      };
      return body.segmentation;
    },
  });

  useEffect(() => {
    if (!settingsQuery.data) {
      return;
    }
    const data = settingsQuery.data;
    const custom = resolveCustomSrxModel(data.customSrxXml);
    setForm({
      enabled: data.enabled,
      useCustom: data.template === "custom",
      template:
        data.template === "html" || data.template === "markdown" ? data.template : "default",
      customSrxModel: custom.model,
      customXmlParseFailed: custom.parseFailed,
      supportsSegmentation: data.supportsSegmentation,
    });
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      if (!form) {
        throw new Error(intl.formatMessage(messages.loadFailed));
      }
      if (form.enabled && form.useCustom) {
        const issues = validateSrxDocument(form.customSrxModel);
        if (issues.length > 0) {
          throw new Error(
            intl.formatMessage(messages.validationFailed, {
              detail: issues[0].message,
            }),
          );
        }
      }
      const segmentation = {
        enabled: form.enabled && form.supportsSegmentation,
        template: form.enabled && form.useCustom ? "custom" : form.template,
        customSrxXml: form.enabled && form.useCustom ? serializeSrxXml(form.customSrxModel) : null,
      };
      const response = await fetch(patchSegmentationPath(organizationSlug, projectId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourcePath,
          segmentation,
          ...(branch?.trim() ? { branch: branch.trim() } : {}),
        }),
      });
      if (!response.ok) {
        throw await readApiResponseError(response, intl.formatMessage(messages.saveFailed));
      }
    },
    onSuccess: async () => {
      toast.success(intl.formatMessage(messages.saveSuccess));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["project-files", organizationSlug, projectId] }),
        queryClient.invalidateQueries({
          queryKey: ["project-file-detail", organizationSlug, projectId, sourcePath],
        }),
        queryClient.invalidateQueries({
          queryKey: ["project-file-segmentation", organizationSlug, projectId, sourcePath, branch],
        }),
      ]);
      onOpenChange(false);
    },
    onError: (error: Error) => {
      failure.show(intl.formatMessage(messages.saveFailed), error);
    },
  });

  const canSplit = form?.supportsSegmentation ?? false;
  const split: Split = !form?.enabled ? "off" : form.useCustom ? "custom" : form.template;
  const rulesLabel = intl.formatMessage(messages.rulesLabel);

  function chooseSplit(next: Split) {
    setForm((current) => {
      if (!current) return current;
      // The rules stay, in case people turn it on again before saving.
      if (next === "off") return { ...current, enabled: false };
      if (next === "custom") return { ...current, enabled: true, useCustom: true };
      return { ...current, enabled: true, useCustom: false, template: next };
    });
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      // Rules have two long fields side by side.
      size={split === "custom" ? "3xl" : "xl"}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      submitLabel={<FormattedMessage {...messages.save} />}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitDisabled={!canSplit}
      pending={saveMutation.isPending}
      failure={failure.notice}
      warning={
        split === "custom" && form?.customXmlParseFailed ? (
          <FormattedMessage {...messages.customXmlParseFailed} />
        ) : null
      }
      note={canSplit ? <FormattedMessage {...messages.saveNote} /> : null}
      onSubmit={() => saveMutation.mutate()}
    >
      {settingsQuery.isError && !form ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          description={settingsQuery.error.message}
          onRetry={() => void settingsQuery.refetch()}
          retrying={settingsQuery.isFetching}
        />
      ) : !form ? (
        <Skeleton height={16} width="full" />
      ) : !form.supportsSegmentation ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.unsupportedFormat} />
        </Text>
      ) : (
        <>
          <Box>
            <OptionRow
              label={rulesLabel}
              help={SPLIT_OPTIONS.filter(({ value }) => value === split).map(({ value, note }) => (
                <FormattedMessage key={value} {...note} />
              ))}
            >
              <OptionSelect
                label={rulesLabel}
                value={split}
                disabled={saveMutation.isPending}
                onValueChange={chooseSplit}
                options={SPLIT_OPTIONS.map(({ value, label, note, icon }) => ({
                  value,
                  label: intl.formatMessage(label),
                  description: intl.formatMessage(note),
                  icon,
                }))}
              />
            </OptionRow>
          </Box>
          {split === "custom" ? (
            <SrxEditor
              model={form.customSrxModel}
              disabled={saveMutation.isPending}
              onChange={(customSrxModel) =>
                setForm((current) =>
                  current ? { ...current, customSrxModel, customXmlParseFailed: false } : current,
                )
              }
            />
          ) : null}
        </>
      )}
    </FormDialog>
  );
}
