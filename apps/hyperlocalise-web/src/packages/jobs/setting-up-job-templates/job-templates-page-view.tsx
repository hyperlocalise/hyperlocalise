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
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  EyeIcon,
  PencilSimpleIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import type {
  JobTemplateBody,
  JobTemplateRecord,
} from "@/lib/projects/job-templates/job-template-types";
import { SettingsPageBody } from "@/packages/workspace/browsing-settings/settings-layout";

import { JobTemplateDialog } from "./job-template-dialog";
import { createJobTemplatePreset, jobTemplateFormFromRecord } from "./job-template-form";
import { jobTemplatesPageContentMessages as messages } from "./job-templates.messages";
import type { StepAssigneeOptions } from "./step-assignment-fields";

/** How a save ended. An error is for everything else, with the reason in its message. */
export type SavedJobTemplate =
  | { status: "saved"; id: string }
  | { status: "name_taken" }
  /** Someone else saved it first; `latest` is what they saved. */
  | { status: "conflict"; latest: JobTemplateRecord };

type DialogState =
  | { mode: "create" }
  | { mode: "edit" | "view"; template: JobTemplateRecord; conflict?: boolean }
  | null;

const NO_TEMPLATES: JobTemplateRecord[] = [];
const templateKey = (template: JobTemplateRecord) => template.id;

const errorReason = (error: unknown) => (error instanceof Error ? error.message : undefined);

/** The job templates of a workspace: which steps new jobs go through, and who does them. */
export function JobTemplatesPageView({
  templates: loaded,
  isPending,
  loadError,
  canManage,
  showArchived,
  assigneeOptions,
  onShowArchivedChange,
  onEditorOpen,
  onRetry,
  onReload,
  onSave,
  onSetArchived,
}: {
  templates: readonly JobTemplateRecord[] | undefined;
  isPending: boolean;
  /** Why the list did not load, or null. */
  loadError: string | null;
  canManage: boolean;
  showArchived: boolean;
  assigneeOptions: StepAssigneeOptions;
  onShowArchivedChange: (showArchived: boolean) => void;
  /** The time to load `assigneeOptions`. */
  onEditorOpen: () => void;
  onRetry: () => void;
  /** Loads the list again after a change. */
  onReload: () => Promise<void>;
  /** Adds a template, or changes `template`. */
  onSave: (input: {
    body: JobTemplateBody;
    template?: JobTemplateRecord;
  }) => Promise<SavedJobTemplate>;
  onSetArchived: (templateId: string, archived: boolean) => Promise<void>;
}) {
  const intl = useIntl();
  const archiveFailure = useFailureNotice();
  const saveFailure = useFailureNotice();
  const showArchivedId = useId();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [takenName, setTakenName] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const done = useDoneMark();
  const removed = useRemovedRow(loaded ?? NO_TEMPLATES, templateKey);

  const saveTemplate = useAction({
    onStart: () => {
      saveFailure.clear();
      setTakenName(null);
    },
    run: onSave,
    onDone: async (
      saved,
      { body, template }: { body: JobTemplateBody; template?: JobTemplateRecord },
    ) => {
      if (saved.status === "name_taken") {
        // The dialog says so under the name.
        setTakenName(body.name);
        return;
      }
      if (saved.status === "conflict") {
        // The editor starts again from what the other person saved.
        void onReload();
        setDialog({ mode: "edit", template: saved.latest, conflict: true });
        return;
      }
      setDialog(null);
      await onReload();
      done.show(
        intl.formatMessage(template ? doneMarkMessages.saved : doneMarkMessages.added),
        saved.id,
      );
    },
    onFail: (_input, error) =>
      saveFailure.show(intl.formatMessage(messages.saveFailed), errorReason(error)),
  });

  const setArchived = useAction({
    onStart: archiveFailure.clear,
    run: ({ template, archived }: { template: JobTemplateRecord; archived: boolean }) =>
      onSetArchived(template.id, archived),
    onDone: async (_result, { template, archived }) => {
      if (archived) {
        // It stays in its place with Undo, also when the list hides archived templates.
        removed.remove(
          { ...template, archivedAt: new Date().toISOString() },
          intl.formatMessage(doneMarkMessages.archived),
          { canUndo: true },
        );
        await onReload();
        return;
      }
      await onReload();
      removed.clear();
      done.show(intl.formatMessage(doneMarkMessages.restored), template.id);
    },
    onFail: ({ template, archived }, error) => {
      setFailedId(template.id);
      archiveFailure.show(
        intl.formatMessage(archived ? messages.archiveFailed : messages.restoreFailed),
        errorReason(error),
      );
    },
  });

  function openDialog(next: DialogState) {
    setTakenName(null);
    saveFailure.clear();
    setDialog(next);
    if (next) onEditorOpen();
  }

  const initialValues = useMemo(
    () =>
      dialog && dialog.mode !== "create"
        ? jobTemplateFormFromRecord(dialog.template)
        : createJobTemplatePreset("blank"),
    [dialog],
  );
  const templates = removed.rows;

  return (
    <SettingsPageBody data-testid="page-job-templates">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.pageTitle} />}
        description={<FormattedMessage {...messages.pageDescription} />}
        actions={
          <Box display="flex" flexSize="fixed" alignY="center" spacing="2u">
            <Row spacing="1u" alignY="center" width="auto">
              <Switch
                id={showArchivedId}
                checked={showArchived}
                onCheckedChange={(checked) => {
                  removed.clear();
                  onShowArchivedChange(checked);
                }}
              />
              <Label htmlFor={showArchivedId} weight="regular">
                <FormattedMessage {...messages.showArchived} />
              </Label>
            </Row>
            {canManage ? (
              <Button type="button" onClick={() => openDialog({ mode: "create" })}>
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.addButton} />
              </Button>
            ) : null}
          </Box>
        }
      />

      {isPending ? (
        <Box display="flex" alignX="center" paddingY="5u">
          <Spinner />
        </Box>
      ) : loadError !== null ? (
        <LoadError title={loadError} onRetry={onRetry} />
      ) : templates.length === 0 ? (
        <Empty frame="dashed">
          <EmptyHeader>
            <EmptyScene scene="memory" />
            <EmptyDescription>
              <FormattedMessage {...(canManage ? messages.emptyManager : messages.emptyMember)} />
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <List spacing="1.5u">
          {templates.map((template) => {
            const isArchived = Boolean(template.archivedAt);
            const archivedMark = removed.markAt(template.id);
            return (
              <ListItem key={template.id}>
                <Box borderRadius="panel" border="standard" padding="2u">
                  <Row
                    spacing="2u"
                    alignX="spaceBetween"
                    alignY="start"
                    wrap="wrap"
                    constrainChildren={false}
                  >
                    <Box display="grid" minWidth="0" flexSize="grow" spacing="1u">
                      <Row
                        spacing="1u"
                        alignY="center"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                        minWidth="0"
                      >
                        <Text lineClamp={1} weight="medium" size="inherit">
                          {template.name}
                        </Text>
                        {archivedMark ?? done.markAt(template.id)}
                        {isArchived && !archivedMark ? (
                          <Badge variant="outline">
                            <FormattedMessage {...messages.archivedBadge} />
                          </Badge>
                        ) : null}
                      </Row>
                      {template.description ? (
                        <Text size="small" tone="subtle">
                          {template.description}
                        </Text>
                      ) : null}
                      <Row
                        tagName="ol"
                        aria-label={intl.formatMessage(messages.stepsSummaryLabel)}
                        spacing="1u"
                        alignY="center"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                        textSize="small"
                      >
                        {template.head === "ai_translate" ? (
                          <Box tagName="li">
                            <Badge variant="secondary">
                              <FormattedMessage {...messages.aiHeadBadge} />
                            </Badge>
                          </Box>
                        ) : null}
                        {template.steps.map((step, index) => (
                          <Row tagName="li" key={step.id} spacing="1u" alignY="center" width="auto">
                            {index > 0 || template.head === "ai_translate" ? (
                              <Text tagName="span" aria-hidden tone="subtle" size="inherit">
                                →
                              </Text>
                            ) : null}
                            <Text tagName="span" size="inherit">
                              {step.title ||
                                intl.formatMessage(
                                  step.step === "proofread"
                                    ? messages.stepProofread
                                    : step.step === "translate"
                                      ? messages.stepTranslate
                                      : messages.stepPostEdit,
                                )}
                            </Text>
                          </Row>
                        ))}
                      </Row>
                      <Text size="xsmall" tone="subtle">
                        {intl.formatMessage(messages.revision, { revision: template.revision })}
                      </Text>
                    </Box>
                    <Box display="flex" flexSize="fixed" spacing="1u">
                      {canManage && !isArchived ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openDialog({ mode: "edit", template })}
                        >
                          <PencilSimpleIcon data-icon="inline-start" />
                          <FormattedMessage {...messages.edit} />
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openDialog({ mode: "view", template })}
                        >
                          <EyeIcon data-icon="inline-start" />
                          <FormattedMessage {...messages.view} />
                        </Button>
                      )}
                      {canManage ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={setArchived.isPending}
                          onClick={() => setArchived.start({ template, archived: !isArchived })}
                        >
                          {isArchived ? (
                            <ArrowCounterClockwiseIcon data-icon="inline-start" />
                          ) : (
                            <ArchiveIcon data-icon="inline-start" />
                          )}
                          <FormattedMessage
                            {...(archivedMark
                              ? doneMarkMessages.undo
                              : isArchived
                                ? messages.restore
                                : messages.archive)}
                          />
                        </Button>
                      ) : null}
                    </Box>
                  </Row>
                  {failedId === template.id && archiveFailure.notice ? (
                    <Box paddingTop="1.5u">{archiveFailure.notice}</Box>
                  ) : null}
                </Box>
              </ListItem>
            );
          })}
        </List>
      )}

      <JobTemplateDialog
        open={dialog !== null}
        mode={dialog?.mode ?? "create"}
        initialValues={initialValues}
        assigneeOptions={assigneeOptions}
        isSaving={saveTemplate.isPending}
        conflict={dialog?.mode === "edit" && Boolean(dialog.conflict)}
        takenName={takenName}
        failure={saveFailure.notice}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        onSubmit={(body) =>
          saveTemplate.start({
            body,
            template: dialog?.mode === "edit" ? dialog.template : undefined,
          })
        }
      />
    </SettingsPageBody>
  );
}
