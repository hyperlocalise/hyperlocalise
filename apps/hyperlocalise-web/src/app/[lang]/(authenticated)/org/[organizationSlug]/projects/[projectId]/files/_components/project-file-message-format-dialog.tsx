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
import { useId, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import {
  PlaceholderPatternsField,
  readPlaceholderPatternsText,
} from "@/components/placeholder-patterns/placeholder-patterns-field";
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
import { ArrowClockwiseIcon, FloppyDiskIcon } from "@phosphor-icons/react";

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
  const useProjectFieldId = useId();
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
  const loadErrorMessage =
    settingsQuery.error instanceof Error
      ? settingsQuery.error.message
      : intl.formatMessage(messages.loadFailed);

  const saveMutation = useMutation({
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
      toast.error(error.message);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>

        {settingsQuery.isError ? (
          <Text size="small" tone="critical" role="alert">
            {loadErrorMessage}
          </Text>
        ) : messageFormat === null ? (
          <Box display="flex" alignX="center" paddingY="4u">
            <Spinner />
          </Box>
        ) : (
          <Rows spacing="1u">
            <Label htmlFor="message-format-select">
              <FormattedMessage {...messages.formatLabel} />
            </Label>
            <Select
              value={messageFormat}
              onValueChange={(value) => setSelected(normalizeMessageFormat(value))}
            >
              <SelectTrigger id="message-format-select">
                <SelectValue>
                  <FormattedMessage {...FORMAT_LABELS[messageFormat]} />
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {messageFormats.map((format) => (
                  <SelectItem key={format} value={format}>
                    <FormattedMessage {...FORMAT_LABELS[format]} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Text size="small" tone="subtle">
              <FormattedMessage {...FORMAT_HINTS[messageFormat]} />
            </Text>

            <div className="mt-4 flex items-center gap-2">
              <Checkbox
                id={useProjectFieldId}
                checked={usesProjectPatterns}
                onCheckedChange={(checked) => {
                  const next = checked === true;
                  if (!next && patternsDraft === null && settingsQuery.data) {
                    // Start the file's own list from what it uses now.
                    setPatternsDraft(settingsQuery.data.placeholderPatterns.join("\n"));
                  }
                  setUsesProjectDraft(next);
                }}
              />
              <Label htmlFor={useProjectFieldId} className="font-normal">
                <FormattedMessage {...messages.useProjectPatterns} />
              </Label>
            </div>
            <PlaceholderPatternsField
              className="mt-2 flex flex-col gap-2"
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
              onTextChange={setPatternsDraft}
            />
          </Rows>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          {settingsQuery.isError ? (
            <Button
              type="button"
              disabled={settingsQuery.isFetching}
              onClick={() => {
                void settingsQuery.refetch();
              }}
            >
              {settingsQuery.isFetching ? (
                <Spinner className="size-4" data-icon="inline-start" />
              ) : (
                <ArrowClockwiseIcon data-icon="inline-start" />
              )}
              <FormattedMessage {...messages.retry} />
            </Button>
          ) : (
            <Button
              type="button"
              disabled={messageFormat === null || patternsInvalid || saveMutation.isPending}
              onClick={() => {
                if (messageFormat) {
                  saveMutation.mutate({
                    messageFormat,
                    placeholderPatterns: usesProjectPatterns ? null : patternsDraftState.patterns,
                  });
                }
              }}
            >
              {saveMutation.isPending ? (
                <Spinner className="size-4" data-icon="inline-start" />
              ) : (
                <FloppyDiskIcon data-icon="inline-start" />
              )}
              <FormattedMessage {...messages.save} />
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
