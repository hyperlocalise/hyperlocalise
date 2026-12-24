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

import { useFailureNotice } from "@/components/ui/failure-notice";
import { MarkdownPreview } from "@/packages/editing-markdown/markdown-content";
import { MarkdownEditor } from "@/packages/editing-markdown/markdown-editor";
import { organizationImages } from "@/lib/files/organization-images";
import { Button } from "@/components/ui/button";
import { ExpandableContent } from "@/components/ui/expandable-content";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { PROVIDER_JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/projects/jobs/job-description-limits";

import { providerJobDescriptionFieldMessages } from "./provider-job-description-field.messages";

export function ProviderJobDescriptionFieldView({
  description,
  editable,
  initialDraft,
  initialIsEditing = false,
  onCancel,
  isSaving = false,
  maxLength = PROVIDER_JOB_DESCRIPTION_MAX_LENGTH,
  imageUpload = null,
  onSaveDescription,
}: {
  description: string;
  editable: boolean;
  initialDraft?: string;
  initialIsEditing?: boolean;
  /** Called after the editor is closed without saving. */
  onCancel?: () => void;
  isSaving?: boolean;
  maxLength?: number;
  imageUpload?: { organizationSlug: string; projectId?: string | null } | null;
  onSaveDescription?: (description: string) => Promise<string | void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [isEditing, setIsEditing] = useState(initialIsEditing);
  const [draftState, setDraftState] = useState({
    baseDescription: description,
    draft: initialDraft ?? description,
  });
  const draft = draftState.baseDescription === description ? draftState.draft : description;
  const isDirty = draft !== description;
  const isTooLong = draft.trim().length > maxLength;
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

    return (
      <ExpandableContent>
        <MarkdownPreview value={description} variant="minimal" />
      </ExpandableContent>
    );
  }

  if (!isEditing) {
    return (
      <div className="group/description relative">
        <ExpandableContent>
          <MarkdownPreview
            value={description}
            emptyMessage={noDescription}
            variant="minimal"
            className="min-h-8 pe-10"
          />
        </ExpandableContent>
        <Button
          type="button"
          size="icon-sm"
          variant="quiet"
          aria-label={intl.formatMessage(providerJobDescriptionFieldMessages.editAriaLabel)}
          corner="flush"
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
    <Rows spacing="1.5u">
      <MarkdownEditor
        value={draft}
        onChange={(nextDraft) => {
          setDraftState({ baseDescription: description, draft: nextDraft });
        }}
        disabled={savePending}
        images={imageUpload ? organizationImages(imageUpload) : null}
      />
      {isTooLong ? (
        <Text size="small" tone="critical" role="alert">
          <FormattedMessage
            {...providerJobDescriptionFieldMessages.tooLong}
            values={{ max: maxLength }}
          />
        </Text>
      ) : null}
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Button
          size="sm"
          pending={savePending}
          pendingLabel={<FormattedMessage {...providerJobDescriptionFieldMessages.saving} />}
          disabled={!isDirty || isTooLong || !onSaveDescription}
          onClick={async () => {
            if (!onSaveDescription) {
              return;
            }

            failure.clear();
            setInternalIsSaving(true);
            try {
              const nextDescription = (await onSaveDescription(draft)) ?? draft;
              setDraftState({ baseDescription: nextDescription, draft: nextDescription });
              setIsEditing(false);
            } catch (error) {
              failure.show(
                intl.formatMessage(providerJobDescriptionFieldMessages.saveFailedFallback),
                error,
              );
            } finally {
              setInternalIsSaving(false);
            }
          }}
        >
          <FormattedMessage {...providerJobDescriptionFieldMessages.saveDescription} />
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
            failure.clear();
            onCancel?.();
          }}
        >
          <FormattedMessage {...providerJobDescriptionFieldMessages.cancel} />
        </Button>
      </Row>
      {failure.notice}
    </Rows>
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
  const { client: goSvcClient } = useGoSvcClient();

  const saveMutation = useMutation({
    mutationFn: async (nextDraft: string) => {
      const body = await goSvcClient.tms
        .updateJob<{ externalProviderPayload?: Record<string, unknown> }>(
          organizationSlug,
          encodedJobId,
          { description: nextDraft },
        )
        .catch((error: unknown) => {
          throw new Error(
            goSvcErrorMessage(
              error,
              intl.formatMessage(providerJobDescriptionFieldMessages.saveFailedFallback),
            ),
            { cause: error },
          );
        });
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
    />
  );
}
