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
import { observer } from "mobx-react-lite";
import { useRef, type ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LockedNote } from "@/components/ui/locked";
import { Title, TypographyP } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import { SaveErrorAlert } from "@/packages/hyperlab/explaining-failures/save-error-alert";
import type { RenderExperimentLink } from "@/packages/hyperlab/running-experiments/experiment-issues";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabLoadingRows } from "@/packages/hyperlab/showing-pages/loading-rows";
import { HyperlabPageShell } from "@/packages/hyperlab/showing-pages/page-shell";
import { DeleteSharedItem } from "@/packages/hyperlab/tracking-usage/delete-shared-item";
import {
  usageOf,
  type HyperlabUsage,
  type RenderUsageLink,
} from "@/packages/hyperlab/tracking-usage/usage";

import { HyperlabFlagAssignments } from "./assigning-flags/flag-assignments";
import type { RenderAssignmentDialog } from "./assignment-dialog";
import type { HyperlabFlag, HyperlabFlagConfig } from "./flag";
import { FlagKindBadge } from "./flag-kind-badge";
import type { HyperlabFlagStore } from "./flag-store";
import { HyperlabJsonEditor } from "./json-editor";
import { createFlagDialogMessages } from "./create-flag-dialog.messages";
import { flagPageMessages as messages } from "./flag-page.messages";

type FlagDetail = { flag: HyperlabFlag; config: HyperlabFlagConfig; usage?: HyperlabUsage };

/** One flag: its value when it is always on, or the variants that turn it on. */
export const HyperlabFlagPage = observer(function HyperlabFlagPage({
  store,
  detail,
  canWrite,
  onSaveDescription,
  onSaveConfig,
  onReload,
  onUsageChange,
  onDelete,
  onDeleted,
  onRemoveAssignment,
  onReloadAssignments,
  renderAssignmentDialog,
  renderIssueLink,
  listLink,
  renderExperimentLink,
}: {
  /** The unsaved description and value. */
  store: HyperlabFlagStore;
  detail: Loaded<FlagDetail>;
  canWrite: boolean;
  onSaveDescription: (description: string) => Promise<unknown>;
  onSaveConfig: (value: unknown) => Promise<unknown>;
  /** Loads the flag again after a save, also when a part of it failed. */
  onReload: () => Promise<unknown>;
  /** A refused delete says what uses the flag now. */
  onUsageChange: (usage: HyperlabUsage) => void;
  onDelete: () => Promise<unknown>;
  onDeleted: () => void;
  onRemoveAssignment: (assignmentId: string) => Promise<unknown>;
  onReloadAssignments: (experimentId: string) => Promise<unknown>;
  renderAssignmentDialog: RenderAssignmentDialog;
  /** Links to an experiment in a sentence about a problem. */
  renderIssueLink: RenderExperimentLink;
  /** A link without content, back to the list. */
  listLink: ReactElement;
  renderExperimentLink: RenderUsageLink;
}) {
  const intl = useIntl();
  const assignments = useRef<HTMLDivElement>(null);
  const flag = detail.data?.flag;
  const usage = usageOf(detail.data);

  const done = useDoneMark();
  const saving = useAction({
    run: async (_input: void) => {
      const { description, configText, config } = store;
      // Separate requests: whichever succeeds is no longer unsaved, so a retry sends only the rest.
      const results = await Promise.allSettled([
        store.descriptionDirty
          ? onSaveDescription(description).then(() => store.markDescriptionSaved(description))
          : undefined,
        store.configDirty && config.ok
          ? onSaveConfig(config.value).then(() => store.markConfigSaved(configText))
          : undefined,
      ]);
      const failed = results.find((result) => result.status === "rejected");
      if (failed) {
        throw failed.reason;
      }
    },
    onDone: async () => {
      done.show(intl.formatMessage(doneMarkMessages.saved));
      await onReload();
    },
    onFail: () => void onReload(),
  });

  const isInvalid = flag?.kind === "config" && store.configDirty && !store.config.ok;

  return (
    <HyperlabPageShell
      testId="page-hyperlab-flag-detail"
      title={flag?.key ?? intl.formatMessage(messages.flagsTitle)}
      backLink={listLink}
      actions={
        <>
          <Badge variant="outline">
            <FormattedMessage {...messages.workspaceBadge} />
          </Badge>
          {canWrite && flag ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={!store.isDirty || saving.isPending}
                onClick={() => {
                  store.discard();
                  saving.clearError();
                }}
              >
                <FormattedMessage {...messages.cancel} />
              </Button>
              <Button
                type="button"
                pending={saving.isPending}
                pendingLabel={<FormattedMessage {...messages.saving} />}
                done={done.labelAt()}
                disabled={!store.isDirty || isInvalid}
                onClick={() => saving.start()}
              >
                <FormattedMessage {...messages.saveChanges} />
              </Button>
            </>
          ) : null}
        </>
      }
    >
      {detail.error ? <HyperlabLoadError error={detail.error} onRetry={detail.onRetry} /> : null}
      {detail.isPending ? <HyperlabLoadingRows /> : null}
      {flag ? (
        <Rows spacing="3u">
          {canWrite ? null : (
            <LockedNote kind="viewOnly">
              <FormattedMessage {...messages.viewOnly} />
            </LockedNote>
          )}
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            <FlagKindBadge kind={flag.kind} />
            <code className="font-mono text-xs wrap-anywhere">{flag.key}</code>
            <CopyButton value={flag.key} label={intl.formatMessage(messages.copyKey)} />
            {store.isDirty ? (
              <Badge variant="secondary">
                <FormattedMessage {...messages.unsaved} />
              </Badge>
            ) : null}
          </Row>
          {saving.error ? <SaveErrorAlert error={saving.error} /> : null}
          <ViewOnlyFields when={!canWrite}>
            <Box maxWidth="form">
              <Field>
                <FieldLabel htmlFor="hyperlab-flag-description">
                  <FormattedMessage {...createFlagDialogMessages.description} />
                </FieldLabel>
                <Input
                  id="hyperlab-flag-description"
                  value={store.description}
                  onChange={(event) => store.setDescription(event.target.value)}
                />
              </Field>
            </Box>
          </ViewOnlyFields>
          {flag.kind === "config" ? (
            <Rows tagName="section" spacing="1.5u">
              <Title tagName="h2" typographyRole="section-title" id="hyperlab-flag-config-label">
                <FormattedMessage {...messages.jsonTitle} />
              </Title>
              <Alert intent="warning" announce="static">
                <AlertDescription>
                  <FormattedMessage {...messages.configNotice} />
                </AlertDescription>
              </Alert>
              <ViewOnlyFields when={!canWrite}>
                <HyperlabJsonEditor
                  id="hyperlab-flag-config"
                  labelledBy="hyperlab-flag-config-label"
                  value={store.configText}
                  result={store.config}
                  onChange={(text) => store.setConfigText(text)}
                  onFormat={() => store.formatConfig()}
                />
              </ViewOnlyFields>
              {store.configDirty ? (
                <TypographyP size="xsmall" tone="subtle" breakBehavior="anywhere">
                  <FormattedMessage
                    {...messages.currentValue}
                    values={{
                      value: (
                        <code className="font-mono">
                          {JSON.stringify(detail.data?.config.value ?? null)}
                        </code>
                      ),
                    }}
                  />
                </TypographyP>
              ) : null}
            </Rows>
          ) : (
            <div ref={assignments} tabIndex={-1} className="scroll-mt-4 outline-none">
              <HyperlabFlagAssignments
                flag={flag}
                usage={usage}
                canWrite={canWrite}
                onRemove={onRemoveAssignment}
                onReload={onReloadAssignments}
                renderAssignmentDialog={renderAssignmentDialog}
                renderIssueLink={renderIssueLink}
                renderExperimentLink={renderExperimentLink}
              />
            </div>
          )}
          {canWrite ? (
            <DeleteSharedItem
              renderExperimentLink={renderExperimentLink}
              kind={flag.kind === "config" ? "config" : "flag"}
              name={flag.key}
              usage={usage}
              onUsage={onUsageChange}
              onReview={() => {
                assignments.current?.scrollIntoView({ block: "start" });
                assignments.current?.focus({ preventScroll: true });
              }}
              onDelete={onDelete}
              onDeleted={onDeleted}
            />
          ) : null}
        </Rows>
      ) : null}
    </HyperlabPageShell>
  );
});
