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
import { ArrowsClockwiseIcon, TrashIcon } from "@phosphor-icons/react";
import { announce } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { LoadingFields } from "@/components/ui/loading-shapes";
import { LockedNote } from "@/components/ui/locked";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { SaveForm } from "@/components/ui/save-form";
import { Section } from "@/components/ui/section";
import { Text, TypographyP } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";

import type { ContentSync, SyncContentLoad, SyncDraft } from "./content-sync";
import { projectContentSyncPanelMessages as messages } from "./content-sync-panel.messages";
import { ContentSyncRuns, LatestSyncState } from "./following-runs/content-sync-runs";
import { syncForm, type SyncConnectionsLoad } from "./sync-form";
import { SyncOptions, type RenderIntegrationsLink } from "./choosing-options/sync-options";

const SYNC_NOW_HINT_ID = "project-sync-now-hint";

/**
 * The page of a saved repository sync: what it syncs, when, and how the last runs went. The app
 * keeps the draft, because what is chosen in it decides what to load.
 */
export function ContentSyncPage({
  contentSync,
  isLoading,
  loadError,
  connections,
  content,
  draft,
  canManage,
  renderIntegrationsLink,
  onDraftChange,
  onDirtyChange,
  onRetry,
  onReload,
  onSave,
  onSyncNow,
  onRemove,
}: {
  contentSync: ContentSync | undefined;
  isLoading: boolean;
  loadError: string | null;
  connections: SyncConnectionsLoad;
  content: SyncContentLoad;
  /** What people changed and did not save, or null. */
  draft: SyncDraft | null;
  canManage: boolean;
  renderIntegrationsLink: RenderIntegrationsLink;
  onDraftChange: (draft: SyncDraft | null) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onRetry: () => void;
  /** Loads the sync and its runs again, without the repositories. */
  onReload: () => Promise<unknown>;
  /** Is over once the saved sync is loaded. An error's message is shown as the reason. */
  onSave: (draft: SyncDraft) => Promise<unknown>;
  onSyncNow: () => Promise<unknown>;
  /** Removes the sync and leaves for another page, because there is nothing left to show. */
  onRemove: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const [isRemoveOpen, setIsRemoveOpen] = useState(false);
  const saved = contentSync?.sync ?? null;
  const runs = contentSync?.runs ?? [];
  const isRunning = runs[0]?.status === "running";
  const form = syncForm({ saved, draft, connections, content, canManage, onDraftChange });
  const { isDirty } = form;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const done = useDoneMark();
  const saveFailure = useFailureNotice();
  const syncNowFailure = useFailureNotice();
  const removeFailure = useFailureNotice();
  const save = useAction({
    onStart: saveFailure.clear,
    run: onSave,
    onDone: () => {
      onDraftChange(null);
      done.show(intl.formatMessage(doneMarkMessages.saved), "save");
    },
    onFail: (_draft, error) => saveFailure.show(intl.formatMessage(messages.saveError), error),
  });
  // Save changes is the one solid button while its bar is there, also while it says "Saved".
  const isSaveShown = isDirty || save.isPending || done.labelAt("save") !== null;
  const syncNow = useAction({
    onStart: syncNowFailure.clear,
    run: (_input: undefined) => onSyncNow(),
    onDone: async () => {
      announce(intl.formatMessage(messages.syncStarted));
      await onReload();
    },
    onFail: (_input, error) => {
      syncNowFailure.show(intl.formatMessage(messages.syncStartError), error);
      void onReload();
    },
  });
  const remove = useAction({
    onStart: removeFailure.clear,
    run: (_input: undefined) => onRemove(),
    onDone: () => setIsRemoveOpen(false),
    onFail: (_input, error) => removeFailure.show(intl.formatMessage(messages.removeError), error),
  });

  const isBusy = save.isPending || remove.isPending;

  return (
    <PageShell data-testid="page-project-repository-sync">
      <PageHeader
        titleVisibility="visible"
        title={saved?.syncConfig?.resourceKey ?? intl.formatMessage(messages.title)}
        badge={
          saved ? (
            <LatestSyncState
              sync={saved}
              runs={runs}
              lastSyncedAt={contentSync?.lastSyncedAt ?? null}
            />
          ) : null
        }
        description={
          !canManage && contentSync && !saved ? <FormattedMessage {...messages.notSetUp} /> : null
        }
        actions={
          saved && canManage ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy || isRunning}
                onClick={() => setIsRemoveOpen(true)}
              >
                <TrashIcon data-icon="inline-start" />
                <FormattedMessage {...messages.remove} />
              </Button>
              <Button
                type="button"
                variant={isSaveShown ? "outline" : "default"}
                size="sm"
                pending={isRunning || syncNow.isPending}
                disabled={
                  isDirty || form.isRepositoryMissing || form.isGitLabConnectionRemoved || isBusy
                }
                aria-describedby={isRunning || isDirty ? SYNC_NOW_HINT_ID : undefined}
                onClick={() => syncNow.start(undefined)}
              >
                <ArrowsClockwiseIcon data-icon="inline-start" />
                <FormattedMessage {...messages.syncNow} />
              </Button>
            </>
          ) : null
        }
      />
      {!canManage && saved ? (
        <LockedNote kind="viewOnly">
          <FormattedMessage {...messages.viewOnly} />
        </LockedNote>
      ) : null}
      {syncNowFailure.notice}
      {isLoading ? (
        <LoadingFields fields={4} />
      ) : loadError && !contentSync ? (
        <LoadError size="compact" title={loadError} onRetry={onRetry} />
      ) : saved ? (
        <Box maxWidth="article">
          <SaveForm
            spacing="4u"
            changes={form.changed.size}
            isWrong={!form.isComplete}
            onSave={() => save.start(form.values)}
            onDiscard={() => {
              saveFailure.clear();
              onDraftChange(null);
            }}
            pending={save.isPending}
            done={done.labelAt("save")}
            failure={saveFailure.notice}
            saveDisabled={remove.isPending}
            note={
              isRunning ? null : (
                <Text tagName="span" size="inherit" id={SYNC_NOW_HINT_ID}>
                  <FormattedMessage {...messages.saveBeforeSync} />
                </Text>
              )
            }
          >
            <Section title={<FormattedMessage {...messages.settingsSection} />}>
              <Rows spacing="1u">
                <ViewOnlyFields when={!canManage}>
                  <SyncOptions
                    form={form}
                    disabled={isBusy}
                    renderIntegrationsLink={renderIntegrationsLink}
                  />
                </ViewOnlyFields>
                {canManage && isRunning ? (
                  <TypographyP id={SYNC_NOW_HINT_ID} size="small">
                    <FormattedMessage {...messages.syncRunning} />
                  </TypographyP>
                ) : null}
              </Rows>
            </Section>
            <ContentSyncRuns runs={runs} />
          </SaveForm>
        </Box>
      ) : null}
      <DeleteDialog
        open={isRemoveOpen}
        onOpenChange={(open) => {
          if (!open) {
            setIsRemoveOpen(false);
            removeFailure.clear();
          }
        }}
        title={<FormattedMessage {...messages.removeTitle} />}
        description={<FormattedMessage {...messages.removeDescription} />}
        confirmLabel={<FormattedMessage {...messages.removeConfirm} />}
        pending={remove.isPending}
        failure={removeFailure.notice}
        onConfirm={() => remove.start(undefined)}
      />
    </PageShell>
  );
}
