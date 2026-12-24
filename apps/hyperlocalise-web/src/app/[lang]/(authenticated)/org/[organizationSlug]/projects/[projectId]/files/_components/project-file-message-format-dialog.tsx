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
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BracketsCurlyIcon, CodeIcon, FloppyDiskIcon, MagicWandIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import {
  PlaceholderPatternsField,
  readPlaceholderPatternsText,
} from "@/components/placeholder-patterns/placeholder-patterns-field";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { OptionCheckbox, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import {
  type MessageFormat,
  messageFormats,
  normalizeMessageFormat,
} from "@/lib/i18n/message-format";
import {
  MAX_PLACEHOLDER_PATTERNS,
  normalizePlaceholderPatterns,
} from "@/lib/i18n/placeholder-patterns";

import { projectFileMessageFormatDialogMessages as messages } from "./project-file-message-format-dialog.messages";

const FORMAT_ICONS = {
  auto: <MagicWandIcon aria-hidden className="size-4 text-primary" />,
  icu: <BracketsCurlyIcon aria-hidden className="size-4 text-primary" />,
  i18next: <CodeIcon aria-hidden className="size-4 text-primary" />,
} satisfies Record<MessageFormat, unknown>;

const FORMAT_LABELS: Record<MessageFormat, MessageDescriptor> = {
  auto: messages.formatAuto,
  icu: messages.formatIcu,
  i18next: messages.formatI18next,
};

const FORMAT_HINTS: Record<MessageFormat, MessageDescriptor> = {
  auto: messages.formatAutoHint,
  icu: messages.formatIcuHint,
  i18next: messages.formatI18nextHint,
};

type PlaceholderSettings = {
  messageFormat: MessageFormat;
  /** The patterns the file uses: its own, or the project's. */
  placeholderPatterns: string[];
  usesProjectPlaceholderPatterns: boolean;
  projectPlaceholderPatterns: string[];
};

type PlaceholderSettingsUpdate = {
  messageFormat: MessageFormat;
  /** The file's own patterns; null uses the project's. */
  placeholderPatterns: string[] | null;
};

function messageFormatApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files["message-format"];
}

export function ProjectFileMessageFormatDialog({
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
  const [selected, setSelected] = useState<MessageFormat | null>(null);
  const [patternsDraft, setPatternsDraft] = useState<string | null>(null);
  const [usesProjectDraft, setUsesProjectDraft] = useState<boolean | null>(null);
  const failure = useFailureNotice();
  const queryKey = ["project-file-message-format", organizationSlug, projectId, sourcePath, branch];

  const settingsQuery = useQuery({
    queryKey,
    enabled: open,
    queryFn: async () => {
      const fallback = intl.formatMessage(messages.loadFailed);
      try {
        const response = await messageFormatApi().$get({
          param: { organizationSlug, projectId },
          query: { sourcePath, ...(branch?.trim() ? { branch: branch.trim() } : {}) },
        });
        if (response.status !== 200) {
          throw await readApiResponseError(response, fallback);
        }
        const body = await response.json();
        return {
          messageFormat: normalizeMessageFormat(body.messageFormat),
          placeholderPatterns: normalizePlaceholderPatterns(body.placeholderPatterns),
          usesProjectPlaceholderPatterns: body.usesProjectPlaceholderPatterns === true,
          projectPlaceholderPatterns: normalizePlaceholderPatterns(body.projectPlaceholderPatterns),
        } satisfies PlaceholderSettings;
      } catch (error) {
        if (error instanceof ApiResponseError) {
          throw error;
        }
        throw new Error(fallback, { cause: error instanceof Error ? error : undefined });
      }
    },
  });

  const messageFormat = selected ?? settingsQuery.data?.messageFormat ?? null;
  const usesProjectPatterns =
    usesProjectDraft ?? settingsQuery.data?.usesProjectPlaceholderPatterns ?? false;
  const projectPatternsText = settingsQuery.data?.projectPlaceholderPatterns.join("\n") ?? "";
  const patternsText = usesProjectPatterns
    ? projectPatternsText
    : (patternsDraft ?? settingsQuery.data?.placeholderPatterns.join("\n") ?? "");
  const patternsDraftState = useMemo(
    () => readPlaceholderPatternsText(patternsText),
    [patternsText],
  );
  const patternsInvalid = !usesProjectPatterns && patternsDraftState.invalid;

  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (value: PlaceholderSettingsUpdate) => {
      const response = await messageFormatApi().$patch({
        param: { organizationSlug, projectId },
        json: {
          sourcePath,
          messageFormat: value.messageFormat,
          placeholderPatterns: value.placeholderPatterns,
          ...(branch?.trim() ? { branch: branch.trim() } : {}),
        },
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, intl.formatMessage(messages.saveFailed));
      }
    },
    onSuccess: async () => {
      toast.success(intl.formatMessage(messages.saveSuccess));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({
          queryKey: ["project-file-detail", organizationSlug, projectId, sourcePath],
        }),
      ]);
      onOpenChange(false);
    },
    onError: (error: Error) => {
      failure.show(intl.formatMessage(messages.saveFailed), error);
    },
  });

  const formatLabel = intl.formatMessage(messages.formatLabel);

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      submitLabel={<FormattedMessage {...messages.save} />}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitDisabled={messageFormat === null || patternsInvalid}
      pending={saveMutation.isPending}
      failure={failure.notice}
      onSubmit={() => {
        if (messageFormat) {
          saveMutation.mutate({
            messageFormat,
            placeholderPatterns: usesProjectPatterns ? null : patternsDraftState.patterns,
          });
        }
      }}
    >
      {settingsQuery.isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          description={settingsQuery.error.message}
          onRetry={() => void settingsQuery.refetch()}
          retrying={settingsQuery.isFetching}
        />
      ) : messageFormat === null ? (
        <Skeleton height={64} width="full" />
      ) : (
        <>
          <Box>
            <OptionRow
              label={formatLabel}
              help={<FormattedMessage {...FORMAT_HINTS[messageFormat]} />}
            >
              <OptionSelect
                label={formatLabel}
                value={messageFormat}
                disabled={saveMutation.isPending}
                onValueChange={setSelected}
                options={messageFormats.map((format) => ({
                  value: format,
                  label: intl.formatMessage(FORMAT_LABELS[format]),
                  icon: FORMAT_ICONS[format],
                }))}
              />
            </OptionRow>
            <OptionRow label={<FormattedMessage {...messages.patternsRowLabel} />}>
              <OptionCheckbox
                checked={usesProjectPatterns}
                disabled={saveMutation.isPending}
                onCheckedChange={(next) => {
                  if (!next && patternsDraft === null && settingsQuery.data) {
                    // Start the file's own list from what it uses now.
                    setPatternsDraft(settingsQuery.data.placeholderPatterns.join("\n"));
                  }
                  setUsesProjectDraft(next);
                }}
              >
                <FormattedMessage {...messages.useProjectPatterns} />
              </OptionCheckbox>
            </OptionRow>
          </Box>
          <PlaceholderPatternsField
            label={<FormattedMessage {...messages.patternsLabel} />}
            hint={
              usesProjectPatterns ? (
                projectPatternsText === "" ? (
                  <FormattedMessage {...messages.projectPatternsEmptyHint} />
                ) : (
                  <FormattedMessage {...messages.projectPatternsHint} />
                )
              ) : (
                <FormattedMessage
                  {...messages.patternsHint}
                  values={{ max: MAX_PLACEHOLDER_PATTERNS }}
                />
              )
            }
            text={patternsText}
            readOnly={usesProjectPatterns}
            disabled={saveMutation.isPending}
            onTextChange={setPatternsDraft}
          />
        </>
      )}
    </FormDialog>
  );
}
