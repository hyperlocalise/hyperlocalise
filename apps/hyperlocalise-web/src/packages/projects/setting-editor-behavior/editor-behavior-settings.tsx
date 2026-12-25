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
import { LockedNote } from "@/components/ui/locked";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CheckIcon, PencilSimpleIcon } from "@phosphor-icons/react";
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
import { Switch, SwitchValue } from "@/components/ui/switch";
import { Text, TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { ProjectSettingsSectionHeading } from "@/packages/projects/editing-project-settings/project-settings-section-heading";

import { DeliveryNeeds } from "./delivery-needs";
import type {
  ApprovedTranslationsOnSourceChange,
  EditorBehavior,
  EditorBehaviorChange,
  GroupingPreview,
  ProjectDeliveryRequirement,
} from "./editor-behavior";
import { projectContentEditorBehaviorMessages as messages } from "./editor-behavior-settings.messages";

/** `keyof` on a union gives only shared keys, so take them from each member. */
type BehaviorSetting = EditorBehaviorChange extends infer Change
  ? Change extends unknown
    ? keyof Change
    : never
  : never;

/** How a project handles its strings and translations. Each setting saves by itself. */
export function EditorBehaviorSettings({
  behavior,
  isLoading,
  isError,
  isRetrying,
  canManage,
  onRetry,
  onPreviewGrouping,
  onChange,
}: {
  behavior: EditorBehavior | undefined;
  isLoading: boolean;
  isError: boolean;
  isRetrying: boolean;
  canManage: boolean;
  onRetry: () => void;
  /** Counts what merging identical strings would change, which people see before they agree. */
  onPreviewGrouping: () => Promise<GroupingPreview>;
  /** An error's message is shown to people as the reason. */
  onChange: (change: EditorBehaviorChange) => Promise<unknown>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [failedSetting, setFailedSetting] = useState<BehaviorSetting | null>(null);
  const [confirmError, setConfirmError] = useState<string>();
  const [confirmation, setConfirmation] = useState<
    | { setting: "grouping"; nextValue: boolean; preview?: GroupingPreview }
    | { setting: "sourceText"; nextValue: false }
    | null
  >(null);

  const preview = useAction({
    onStart: failure.clear,
    run: onPreviewGrouping,
    onDone: (counted) =>
      setConfirmation({ setting: "grouping", nextValue: true, preview: counted }),
    onFail: (_input: undefined, error) => {
      setFailedSetting("automaticallyGroupIdenticalStrings");
      failure.show(intl.formatMessage(messages.updateError), error);
    },
  });
  const update = useAction({
    onStart: () => {
      failure.clear();
      setConfirmError(undefined);
    },
    run: onChange,
    onDone: (_result, change) => {
      setConfirmation(null);
      done.show(intl.formatMessage(doneMarkMessages.saved), Object.keys(change)[0]);
    },
    onFail: (change, error) => {
      // The question is still open and shows the failure itself.
      if (confirmation) {
        setConfirmError(
          (error instanceof Error && error.message) || intl.formatMessage(messages.updateError),
        );
        return;
      }
      setFailedSetting(Object.keys(change)[0] as BehaviorSetting);
      failure.show(intl.formatMessage(messages.updateError), error);
    },
  });
  const pending = preview.isPending || update.isPending;
  const sourceChangeOptions = [
    {
      value: "stay_approved",
      label: intl.formatMessage(messages.sourceChangeStayApproved),
    },
    {
      value: "needs_review",
      label: intl.formatMessage(messages.sourceChangeNeedsReview),
    },
  ] satisfies { value: ApprovedTranslationsOnSourceChange; label: string }[];
  // No value until loaded, so a failed load does not show the default as the saved choice.
  const sourceChange = behavior?.approvedTranslationsOnSourceChange ?? null;

  const deliveryOptions = [
    {
      value: "any",
      label: intl.formatMessage(messages.deliveryAny),
    },
    {
      value: "approved",
      label: intl.formatMessage(messages.deliveryApproved),
    },
    {
      value: "one_review",
      label: intl.formatMessage(messages.deliveryOneReview),
    },
    {
      value: "two_reviews",
      label: intl.formatMessage(messages.deliveryTwoReviews),
    },
  ] satisfies { value: ProjectDeliveryRequirement; label: string }[];
  const delivery = behavior ? (behavior.deliveryRequirement ?? "any") : null;

  function renderFailure(setting: BehaviorSetting) {
    return failedSetting === setting && failure.notice ? (
      <Box paddingTop="1u">{failure.notice}</Box>
    ) : null;
  }

  function requestChange(nextValue: boolean) {
    if (nextValue) preview.start(undefined);
    else setConfirmation({ setting: "grouping", nextValue: false });
  }

  // Turning editing on is safe; turning it off lets the next import replace edits made here.
  function requestSourceTextChange(nextValue: boolean) {
    if (nextValue) update.start({ sourceTextEditable: true });
    else setConfirmation({ setting: "sourceText", nextValue: false });
  }

  function confirmChange() {
    if (!confirmation) return;
    update.start(
      confirmation.setting === "grouping"
        ? { automaticallyGroupIdenticalStrings: confirmation.nextValue }
        : { sourceTextEditable: confirmation.nextValue },
    );
  }

  const confirmationMessages =
    confirmation?.setting === "sourceText"
      ? {
          title: messages.sourceTextEditableDisableTitle,
          description: messages.sourceTextEditableDisableDescription,
          confirm: messages.confirmDisableSourceTextEditing,
        }
      : confirmation?.nextValue
        ? {
            title: messages.enableTitle,
            description: messages.enableDescription,
            confirm: messages.confirmEnable,
          }
        : {
            title: messages.disableTitle,
            description: messages.disableDescription,
            confirm: messages.confirmDisable,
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
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
      />
      {!canManage ? (
        <LockedNote kind="viewOnly">
          <FormattedMessage {...messages.managerOnly} />
        </LockedNote>
      ) : null}
      {isError ? (
        <Box borderRadius="standard" background="canvas">
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.loadError} />}
            retrying={isRetrying}
            onRetry={onRetry}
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
              <FormattedMessage {...messages.settingLabel} />
            </label>
          </SettingLabel>
          <Box paddingTop="0.5u">
            <TypographyP maxWidth="42rem" size="small" tone="subtle">
              <FormattedMessage {...messages.settingDescription} />
            </TypographyP>
          </Box>
          {renderFailure("automaticallyGroupIdenticalStrings")}
        </Box>
        {isLoading ? (
          <Spinner />
        ) : !canManage && !isError ? (
          <SwitchValue checked={behavior?.automaticallyGroupIdenticalStrings ?? false} />
        ) : (
          <Switch
            id="automatic-identical-string-grouping"
            checked={behavior?.automaticallyGroupIdenticalStrings ?? false}
            disabled={!canManage || pending || isError}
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
              <FormattedMessage {...messages.sourceChangeLabel} />
            </label>
          </SettingLabel>
          <Box paddingTop="0.5u">
            <TypographyP maxWidth="42rem" size="small" tone="subtle">
              <FormattedMessage {...messages.sourceChangeDescription} />
            </TypographyP>
          </Box>
          {renderFailure("approvedTranslationsOnSourceChange")}
        </Box>
        {isLoading ? (
          <Spinner />
        ) : !canManage && !isError ? (
          <Text size="small" weight="medium">
            {sourceChangeOptions.find((option) => option.value === sourceChange)?.label}
          </Text>
        ) : (
          <Select
            value={sourceChange}
            items={sourceChangeOptions}
            disabled={!canManage || pending || isError}
            onValueChange={(next) => {
              if (next && next !== sourceChange) {
                update.start({ approvedTranslationsOnSourceChange: next });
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
              <FormattedMessage {...messages.deliveryLabel} />
            </label>
          </SettingLabel>
          <Box paddingTop="0.5u">
            <TypographyP maxWidth="42rem" size="small" tone="subtle">
              <FormattedMessage {...messages.deliveryDescription} />
            </TypographyP>
          </Box>
          {delivery ? (
            <Box paddingTop="1u">
              <DeliveryNeeds requirement={delivery} />
            </Box>
          ) : null}
          {renderFailure("deliveryRequirement")}
        </Box>
        {isLoading ? (
          <Spinner />
        ) : !canManage && !isError ? (
          <Text size="small" weight="medium">
            {deliveryOptions.find((option) => option.value === delivery)?.label}
          </Text>
        ) : (
          <Select
            value={delivery}
            items={deliveryOptions}
            disabled={!canManage || pending || isError}
            onValueChange={(next) => {
              if (next && next !== delivery) {
                update.start({ deliveryRequirement: next });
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
              <FormattedMessage {...messages.sourceReviewRequiredLabel} />
            </label>
          </SettingLabel>
          <Box paddingTop="0.5u">
            <TypographyP maxWidth="42rem" size="small" tone="subtle">
              <FormattedMessage {...messages.sourceReviewRequiredDescription} />
            </TypographyP>
          </Box>
          {renderFailure("sourceReviewRequired")}
        </Box>
        {isLoading ? (
          <Spinner />
        ) : !canManage && !isError ? (
          <SwitchValue checked={behavior?.sourceReviewRequired ?? false} />
        ) : (
          <Switch
            id="source-review-required"
            checked={behavior?.sourceReviewRequired ?? false}
            disabled={!canManage || pending || isError}
            onCheckedChange={(checked) => update.start({ sourceReviewRequired: checked })}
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
              <FormattedMessage {...messages.sourceTextEditableLabel} />
            </label>
          </SettingLabel>
          <Box paddingTop="0.5u">
            <TypographyP maxWidth="42rem" size="small" tone="subtle">
              <FormattedMessage {...messages.sourceTextEditableDescription} />
            </TypographyP>
          </Box>
          {renderFailure("sourceTextEditable")}
        </Box>
        {isLoading ? (
          <Spinner />
        ) : !canManage && !isError ? (
          <SwitchValue checked={behavior?.sourceTextEditable ?? false} />
        ) : (
          <Switch
            id="source-text-editable"
            checked={behavior?.sourceTextEditable ?? false}
            disabled={!canManage || pending || isError}
            onCheckedChange={requestSourceTextChange}
          />
        )}
      </Box>
      <ConfirmDialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmation(null);
            setConfirmError(undefined);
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
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        confirmLabel={<FormattedMessage {...confirmationMessages.confirm} />}
        icon={CheckIcon}
        pending={update.isPending}
        error={confirmError}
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
