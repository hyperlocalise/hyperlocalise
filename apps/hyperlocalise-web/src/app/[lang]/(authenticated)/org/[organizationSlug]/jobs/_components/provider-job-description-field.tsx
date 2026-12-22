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
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { MarkdownEditor, MarkdownPreview } from "@/components/markdown-editor/markdown-editor";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client-instance";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { providerJobDescriptionFieldMessages } from "./provider-job-description-field.messages";

export function ProviderJobDescriptionFieldView({
  description,
  editable,
  initialDraft,
  initialIsEditing = false,
  onCancel,
  isSaving = false,
  imageUpload = null,
  onSaveDescription,
  onSaveError,
}: {
  description: string;
  editable: boolean;
  initialDraft?: string;
  initialIsEditing?: boolean;
  /** Called after the editor is closed without saving. */
  onCancel?: () => void;
  isSaving?: boolean;
  imageUpload?: { organizationSlug: string; projectId?: string | null } | null;
  onSaveDescription?: (description: string) => Promise<string | void>;
  onSaveError?: (error: unknown) => void;
}) {
  const intl = useIntl();
  const [isEditing, setIsEditing] = useState(initialIsEditing);
  const [draftState, setDraftState] = useState({
    baseDescription: description,
    draft: initialDraft ?? description,
  });
  const draft = draftState.baseDescription === description ? draftState.draft : description;
  const isDirty = draft !== description;
  const [internalIsSaving, setInternalIsSaving] = useState(false);
  const savePending = isSaving || internalIsSaving;
  const noDescription = intl.formatMessage(providerJobDescriptionFieldMessages.noDescription);

  if (!editable) {
    if (!description.trim()) {
      return (
        <Text size="small" tone="subtle">
          {noDescription}
        </Text>
      );
    }

    return <MarkdownPreview value={description} chrome="minimal" />;
  }

  if (!isEditing) {
    return (
      <div className="group/description relative">
        <MarkdownPreview
          value={description}
          emptyMessage={noDescription}
          chrome="minimal"
          className="min-h-8 pe-10"
        />
        <Button
          type="button"
          size="icon-sm"
          variant="quiet"
          aria-label={intl.formatMessage(providerJobDescriptionFieldMessages.editAriaLabel)}
          className="absolute top-0 end-0"
          onClick={() => {
            setDraftState({ baseDescription: description, draft: description });
            setIsEditing(true);
          }}
        >
          <PencilSimpleIcon />
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <MarkdownEditor
        value={draft}
        onChange={(nextDraft) => {
          setDraftState({ baseDescription: description, draft: nextDraft });
        }}
        disabled={savePending}
        imageUpload={imageUpload}
      />
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Button
          size="sm"
          disabled={!isDirty || savePending || !onSaveDescription}
          onClick={async () => {
            if (!onSaveDescription) {
              return;
            }

            setInternalIsSaving(true);
            try {
              const nextDescription = (await onSaveDescription(draft)) ?? draft;
              setDraftState({ baseDescription: nextDescription, draft: nextDescription });
              setIsEditing(false);
            } catch (error) {
              onSaveError?.(error);
            } finally {
              setInternalIsSaving(false);
            }
          }}
        >
          {savePending ? (
            <FormattedMessage {...providerJobDescriptionFieldMessages.saving} />
          ) : (
            <FormattedMessage {...providerJobDescriptionFieldMessages.saveDescription} />
          )}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!isDirty || savePending}
          onClick={() => {
            setDraftState({ baseDescription: description, draft: description });
          }}
        >
          <FormattedMessage {...providerJobDescriptionFieldMessages.reset} />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={savePending}
          onClick={() => {
            setDraftState({ baseDescription: description, draft: description });
            setIsEditing(false);
            onCancel?.();
          }}
        >
          <FormattedMessage {...providerJobDescriptionFieldMessages.cancel} />
        </Button>
      </Row>
    </div>
  );
}

export function ProviderJobDescriptionField({
  organizationSlug,
  encodedJobId,
  description,
  editable,
  queryKey,
}: {
  organizationSlug: string;
  encodedJobId: string;
  description: string;
  editable: boolean;
  queryKey: readonly unknown[];
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();

  const saveMutation = useMutation({
    mutationFn: async (nextDraft: string) => {
      const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].jobs[
        ":encodedJobId"
      ].$patch({
        param: { organizationSlug, encodedJobId },
        json: { description: nextDraft },
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
          message?: string;
        } | null;
        throw new Error(
          body?.message ??
            body?.error ??
            intl.formatMessage(providerJobDescriptionFieldMessages.saveFailedWithStatus, {
              status: response.status,
            }),
        );
      }

      const body = (await response.json()) as {
        job: { externalProviderPayload?: Record<string, unknown> };
      };
      const nextDescription =
        typeof body.job.externalProviderPayload?.description === "string"
          ? body.job.externalProviderPayload.description
          : nextDraft;

      queryClient.setQueryData(queryKey, (current: unknown) => {
        if (!current || typeof current !== "object" || Array.isArray(current)) {
          return body.job;
        }

        const currentJob = current as { externalProviderPayload?: Record<string, unknown> };
        return {
          ...currentJob,
          externalProviderPayload: {
            ...currentJob.externalProviderPayload,
            ...body.job.externalProviderPayload,
          },
        };
      });

      return nextDescription;
    },
    onSuccess: () => {
      toast.success(intl.formatMessage(providerJobDescriptionFieldMessages.saveSuccess));
    },
  });

  return (
    <ProviderJobDescriptionFieldView
      description={description}
      editable={editable}
      isSaving={saveMutation.isPending}
      imageUpload={{ organizationSlug }}
      onSaveDescription={(nextDescription) => saveMutation.mutateAsync(nextDescription)}
      onSaveError={(error) => {
        toast.error(
          error instanceof Error
            ? error.message
            : intl.formatMessage(providerJobDescriptionFieldMessages.saveFailedFallback),
        );
      }}
    />
  );
}
