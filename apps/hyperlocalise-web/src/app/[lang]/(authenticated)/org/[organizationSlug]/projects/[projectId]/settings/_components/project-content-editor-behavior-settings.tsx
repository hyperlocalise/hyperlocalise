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
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CheckIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { type ReactNode, useState } from "react";

import { LoadError } from "@/components/ui/load-error";
import { Box } from "@/components/ui/layout/box";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Text, TypographyP } from "@/components/ui/typography";
import type {
  ApprovedTranslationsOnSourceChange,
  ProjectDeliveryRequirement,
} from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { DeliveryNeeds } from "../../_components/delivery-needs";
import { projectContentEditorBehaviorMessages } from "./project-content-editor-behavior-settings.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

type ContentEditorBehavior = {
  automaticallyGroupIdenticalStrings: boolean;
  groupingRevision: number;
  approvedTranslationsOnSourceChange: ApprovedTranslationsOnSourceChange;
  deliveryRequirement?: ProjectDeliveryRequirement;
  sourceTextEditable: boolean;
  /** Older go-svc builds leave it out; treat that as off. */
  sourceReviewRequired?: boolean;
  canManage: boolean;
};

type BehaviorChange =
  | { automaticallyGroupIdenticalStrings: boolean }
  | { approvedTranslationsOnSourceChange: ApprovedTranslationsOnSourceChange }
  | { deliveryRequirement: ProjectDeliveryRequirement }
  | { sourceTextEditable: boolean }
  | { sourceReviewRequired: boolean };
/** `keyof` on a union gives only shared keys, so take them from each member. */
type BehaviorSetting = BehaviorChange extends infer Change
  ? Change extends unknown
    ? keyof Change
    : never
  : never;

type Preview = { affectedOccurrences: number; groups: number };

export function ProjectContentEditorBehaviorSettings({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [failedSetting, setFailedSetting] = useState<BehaviorSetting | null>(null);
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [confirmation, setConfirmation] = useState<
    | { setting: "grouping"; nextValue: boolean; preview?: Preview }
    | { setting: "sourceText"; nextValue: false }
    | null
  >(null);
  const queryKey = ["project-content-editor-behavior", organizationSlug, projectId];
  const behaviorQuery = useQuery({
    queryKey,
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.contentEditorBehavior(organizationSlug, projectId);
        return body.contentEditorBehavior as ContentEditorBehavior;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(projectContentEditorBehaviorMessages.loadError),
          ),
          { cause: error },
        );
      }
    },
  });
  const done = useDoneMark();
  const previewMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      try {
        const body = await goSvcClient.project.previewContentEditorBehavior(
          organizationSlug,
          projectId,
        );
        return body.preview as Preview;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(projectContentEditorBehaviorMessages.loadError),
          ),
          { cause: error },
        );
      }
    },
    onSuccess: (preview) => setConfirmation({ setting: "grouping", nextValue: true, preview }),
    onError: (error) => {
      setFailedSetting("automaticallyGroupIdenticalStrings");
      failure.show(intl.formatMessage(projectContentEditorBehaviorMessages.updateError), error);
    },
  });
  const updateMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (change: BehaviorChange) => {
      try {
        const body = await goSvcClient.project.updateContentEditorBehavior(
          organizationSlug,
          projectId,
          change,
        );
        return body.contentEditorBehavior as ContentEditorBehavior;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(projectContentEditorBehaviorMessages.updateError),
          ),
          { cause: error },
        );
      }
    },
    onSuccess: (contentEditorBehavior, change) => {
      queryClient.setQueryData(queryKey, contentEditorBehavior);
      setConfirmation(null);
      done.show(intl.formatMessage(doneMarkMessages.saved), Object.keys(change)[0]);
    },
    onError: (error, change) => {
      // The question is still open and shows the failure itself.
      if (confirmation) return;
      setFailedSetting(Object.keys(change)[0] as BehaviorSetting);
      failure.show(intl.formatMessage(projectContentEditorBehaviorMessages.updateError), error);
    },
  });
  const behavior = behaviorQuery.data;
  const pending = previewMutation.isPending || updateMutation.isPending;
  const sourceChangeOptions = [
    {
      value: "stay_approved",
      label: intl.formatMessage(projectContentEditorBehaviorMessages.sourceChangeStayApproved),
    },
    {
      value: "needs_review",
      label: intl.formatMessage(projectContentEditorBehaviorMessages.sourceChangeNeedsReview),
    },
  ] satisfies { value: ApprovedTranslationsOnSourceChange; label: string }[];
  // No value until loaded, so a failed load does not show the default as the saved choice.
  const sourceChange = behavior?.approvedTranslationsOnSourceChange ?? null;

  const deliveryOptions = [
    {
      value: "any",
      label: intl.formatMessage(projectContentEditorBehaviorMessages.deliveryAny),
    },
    {
      value: "approved",
      label: intl.formatMessage(projectContentEditorBehaviorMessages.deliveryApproved),
    },
    {
      value: "one_review",
      label: intl.formatMessage(projectContentEditorBehaviorMessages.deliveryOneReview),
    },
    {
      value: "two_reviews",
      label: intl.formatMessage(projectContentEditorBehaviorMessages.deliveryTwoReviews),
    },
  ] satisfies { value: ProjectDeliveryRequirement; label: string }[];
  const delivery = behavior ? (behavior.deliveryRequirement ?? "any") : null;

  function renderFailure(setting: BehaviorSetting) {
    return failedSetting === setting && failure.notice ? (
      <Box paddingTop="1u">{failure.notice}</Box>
    ) : null;
  }

  function requestChange(nextValue: boolean) {
    if (nextValue) previewMutation.mutate();
    else setConfirmation({ setting: "grouping", nextValue: false });
  }

  // Turning editing on is safe; turning it off lets the next import replace edits made here.
  function requestSourceTextChange(nextValue: boolean) {
    if (nextValue) updateMutation.mutate({ sourceTextEditable: true });
    else setConfirmation({ setting: "sourceText", nextValue: false });
  }

  function confirmChange() {
    if (!confirmation) return;
    updateMutation.mutate(
      confirmation.setting === "grouping"
        ? { automaticallyGroupIdenticalStrings: confirmation.nextValue }
        : { sourceTextEditable: confirmation.nextValue },
    );
  }

  const confirmationMessages =
    confirmation?.setting === "sourceText"
      ? {
          title: projectContentEditorBehaviorMessages.sourceTextEditableDisableTitle,
          description: projectContentEditorBehaviorMessages.sourceTextEditableDisableDescription,
          confirm: projectContentEditorBehaviorMessages.confirmDisableSourceTextEditing,
        }
      : confirmation?.nextValue
        ? {
            title: projectContentEditorBehaviorMessages.enableTitle,
            description: projectContentEditorBehaviorMessages.enableDescription,
            confirm: projectContentEditorBehaviorMessages.confirmEnable,
          }
        : {
            title: projectContentEditorBehaviorMessages.disableTitle,
            description: projectContentEditorBehaviorMessages.disableDescription,
            confirm: projectContentEditorBehaviorMessages.confirmDisable,
          };

  return (
    <Box
      tagName="section"
      display="flex"
      flexDirection="column"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <ProjectSettingsSectionHeading
        icon={PencilSimpleIcon}
        tone="grove"
        title={<FormattedMessage {...projectContentEditorBehaviorMessages.title} />}
        description={<FormattedMessage {...projectContentEditorBehaviorMessages.description} />}
      />
      {behaviorQuery.isError ? (
        <Box borderRadius="standard" background="canvas">
          <LoadError
            size="compact"
            title={<FormattedMessage {...projectContentEditorBehaviorMessages.loadError} />}
            retrying={behaviorQuery.isFetching}
            onRetry={() => void behaviorQuery.refetch()}
          />
        </Box>
      ) : null}
      <Box
        display="flex"
        alignY="start"
        alignX="spaceBetween"
        spacing="3u"
        borderRadius="standard"
        border="standard"
        background="canvas"
        padding="2u"
      >
        <Box minWidth="0">
          <SettingLabel done={done.markAt("automaticallyGroupIdenticalStrings")}>
            <label htmlFor="automatic-identical-string-grouping" className="text-sm font-medium">
              <FormattedMessage {...projectContentEditorBehaviorMessages.settingLabel} />
            </label>
          </SettingLabel>
          <Box paddingTop="0.5u">
            <TypographyP maxWidth="42rem" size="small" tone="subtle">
              <FormattedMessage {...projectContentEditorBehaviorMessages.settingDescription} />
            </TypographyP>
          </Box>
          {renderFailure("automaticallyGroupIdenticalStrings")}
        </Box>
        {behaviorQuery.isLoading ? (
          <Spinner />
        ) : (
          <Switch
            id="automatic-identical-string-grouping"
            checked={behavior?.automaticallyGroupIdenticalStrings ?? false}
            disabled={!canManage || pending || behaviorQuery.isError}
            onCheckedChange={requestChange}
          />
        )}
      </Box>
      <Box
        display="flex"
        alignX="spaceBetween"
        alignY="start"
        spacing="2u"
        collapseBelow="small"
        borderRadius="standard"
        border="standard"
        background="canvas"
        padding="2u"
      >
        <Box minWidth="0">
          <SettingLabel done={done.markAt("approvedTranslationsOnSourceChange")}>
            <label htmlFor="approved-translations-on-source-change" className="text-sm font-medium">
              <FormattedMessage {...projectContentEditorBehaviorMessages.sourceChangeLabel} />
            </label>
          </SettingLabel>
          <Box paddingTop="0.5u">
            <TypographyP maxWidth="42rem" size="small" tone="subtle">
              <FormattedMessage {...projectContentEditorBehaviorMessages.sourceChangeDescription} />
            </TypographyP>
          </Box>
          {renderFailure("approvedTranslationsOnSourceChange")}
        </Box>
        {behaviorQuery.isLoading ? (
          <Spinner />
        ) : (
          <Select
            value={sourceChange}
            items={sourceChangeOptions}
            disabled={!canManage || pending || behaviorQuery.isError}
            onValueChange={(next) => {
              if (next && next !== sourceChange) {
                updateMutation.mutate({ approvedTranslationsOnSourceChange: next });
              }
            }}
          >
            <SelectTrigger id="approved-translations-on-source-change" width="sm">
              <SelectValue>
                {sourceChangeOptions.find((option) => option.value === sourceChange)?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sourceChangeOptions.map((option) => (
                <SelectItem key={option.value} value={option.value} label={option.label}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Box>
      <Box
        display="flex"
        alignX="spaceBetween"
        alignY="start"
        spacing="2u"
        collapseBelow="small"
        borderRadius="standard"
        border="standard"
        background="canvas"
        padding="2u"
      >
        <Box minWidth="0">
          <SettingLabel done={done.markAt("deliveryRequirement")}>
            <label htmlFor="delivery-requirement" className="text-sm font-medium">
              <FormattedMessage {...projectContentEditorBehaviorMessages.deliveryLabel} />
            </label>
          </SettingLabel>
          <Box paddingTop="0.5u">
            <TypographyP maxWidth="42rem" size="small" tone="subtle">
              <FormattedMessage {...projectContentEditorBehaviorMessages.deliveryDescription} />
            </TypographyP>
          </Box>
          {delivery ? (
            <Box paddingTop="1u">
              <DeliveryNeeds requirement={delivery} />
            </Box>
          ) : null}
          {renderFailure("deliveryRequirement")}
        </Box>
        {behaviorQuery.isLoading ? (
          <Spinner />
        ) : (
          <Select
            value={delivery}
            items={deliveryOptions}
            disabled={!canManage || pending || behaviorQuery.isError}
            onValueChange={(next) => {
              if (next && next !== delivery) {
                updateMutation.mutate({ deliveryRequirement: next });
              }
            }}
          >
            <SelectTrigger id="delivery-requirement" width="md">
              <SelectValue>
                {deliveryOptions.find((option) => option.value === delivery)?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {deliveryOptions.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                  label={option.label}
                  description={<DeliveryNeeds requirement={option.value} />}
                >
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Box>
      <Box
        display="flex"
        alignY="start"
        alignX="spaceBetween"
        spacing="3u"
        borderRadius="standard"
        border="standard"
        background="canvas"
        padding="2u"
      >
        <Box minWidth="0">
          <SettingLabel done={done.markAt("sourceReviewRequired")}>
            <label htmlFor="source-review-required" className="text-sm font-medium">
              <FormattedMessage
                {...projectContentEditorBehaviorMessages.sourceReviewRequiredLabel}
              />
            </label>
          </SettingLabel>
          <Box paddingTop="0.5u">
            <TypographyP maxWidth="42rem" size="small" tone="subtle">
              <FormattedMessage
                {...projectContentEditorBehaviorMessages.sourceReviewRequiredDescription}
              />
            </TypographyP>
          </Box>
          {renderFailure("sourceReviewRequired")}
        </Box>
        {behaviorQuery.isLoading ? (
          <Spinner />
        ) : (
          <Switch
            id="source-review-required"
            checked={behavior?.sourceReviewRequired ?? false}
            disabled={!canManage || pending || behaviorQuery.isError}
            onCheckedChange={(checked) => updateMutation.mutate({ sourceReviewRequired: checked })}
          />
        )}
      </Box>
      <Box
        display="flex"
        alignY="start"
        alignX="spaceBetween"
        spacing="3u"
        borderRadius="standard"
        border="standard"
        background="canvas"
        padding="2u"
      >
        <Box minWidth="0">
          <SettingLabel done={done.markAt("sourceTextEditable")}>
            <label htmlFor="source-text-editable" className="text-sm font-medium">
              <FormattedMessage {...projectContentEditorBehaviorMessages.sourceTextEditableLabel} />
            </label>
          </SettingLabel>
          <Box paddingTop="0.5u">
            <TypographyP maxWidth="42rem" size="small" tone="subtle">
              <FormattedMessage
                {...projectContentEditorBehaviorMessages.sourceTextEditableDescription}
              />
            </TypographyP>
          </Box>
          {renderFailure("sourceTextEditable")}
        </Box>
        {behaviorQuery.isLoading ? (
          <Spinner />
        ) : (
          <Switch
            id="source-text-editable"
            checked={behavior?.sourceTextEditable ?? false}
            disabled={!canManage || pending || behaviorQuery.isError}
            onCheckedChange={requestSourceTextChange}
          />
        )}
      </Box>
      {!canManage ? (
        <TypographyP size="xsmall" tone="subtle">
          <FormattedMessage {...projectContentEditorBehaviorMessages.managerOnly} />
        </TypographyP>
      ) : null}
      <ConfirmDialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmation(null);
            updateMutation.reset();
          }
        }}
        title={<FormattedMessage {...confirmationMessages.title} />}
        description={
          <FormattedMessage
            {...confirmationMessages.description}
            values={{
              occurrences:
                confirmation?.setting === "grouping"
                  ? (confirmation.preview?.affectedOccurrences ?? 0)
                  : 0,
              groups:
                confirmation?.setting === "grouping" ? (confirmation.preview?.groups ?? 0) : 0,
            }}
          />
        }
        cancelLabel={<FormattedMessage {...projectContentEditorBehaviorMessages.cancel} />}
        confirmLabel={<FormattedMessage {...confirmationMessages.confirm} />}
        icon={CheckIcon}
        pending={updateMutation.isPending}
        error={updateMutation.error?.message}
        onConfirm={confirmChange}
      />
    </Box>
  );
}

/** A setting's name, with "Saved" after its last word just after a change. */
function SettingLabel({ done, children }: { done: ReactNode; children: ReactNode }) {
  return (
    <Text tagName="div" size="small">
      {children} {done}
    </Text>
  );
}
