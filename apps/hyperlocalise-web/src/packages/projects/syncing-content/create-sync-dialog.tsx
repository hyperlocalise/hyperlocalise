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
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Rows } from "@/components/ui/layout/rows";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import type { SyncContentLoad, SyncDraft, SyncProvider } from "./content-sync";
import { projectContentSyncPanelMessages as messages } from "./content-sync-panel.messages";
import { syncForm, type SyncConnectionsLoad } from "./sync-form";
import { SyncOptions, type RenderIntegrationsLink } from "./choosing-options/sync-options";

/**
 * Sets up a new repository sync. Mount it when it opens. The app keeps the draft, because what
 * is chosen in it decides what to load.
 */
export function CreateSyncDialog({
  connections,
  content,
  draft,
  startWith,
  renderIntegrationsLink,
  onDraftChange,
  onDirtyChange,
  onClose,
  onCreate,
}: {
  connections: SyncConnectionsLoad;
  content: SyncContentLoad;
  /** What people chose so far, or null. */
  draft: SyncDraft | null;
  /** The form starts with the first of these services that is set up. Every service by default. */
  startWith?: readonly SyncProvider[];
  renderIntegrationsLink: RenderIntegrationsLink;
  onDraftChange: (draft: SyncDraft) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onClose: () => void;
  /** Is over once the page of the new sync opens. An error's message is shown as the reason. */
  onCreate: (draft: SyncDraft) => Promise<unknown>;
}) {
  const intl = useIntl();
  const [showMissing, setShowMissing] = useState(false);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const failure = useFailureNotice();
  const create = useAction({
    onStart: failure.clear,
    run: onCreate,
    onFail: (_draft, error) => failure.show(intl.formatMessage(messages.addError), error),
  });
  const form = syncForm({
    saved: null,
    draft,
    connections,
    content,
    canManage: true,
    startWith,
    onDraftChange,
  });
  const { values, isDirty } = form;
  const isLoading = !connections.isLoaded && !connections.isError;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const note = values.syncOnPush
    ? form.isContentful
      ? messages.notePublish
      : messages.notePush
    : {
        manual: messages.noteManual,
        hourly: messages.noteHourly,
        daily: messages.noteDaily,
      }[values.schedule];

  return (
    <>
      <FormDialog
        open
        size="2xl"
        onOpenChange={(open) => {
          if (open || create.isPending) return;
          if (isDirty) setIsDiscardOpen(true);
          else onClose();
        }}
        title={<FormattedMessage {...messages.newTitle} />}
        description={<FormattedMessage {...messages.newDescription} />}
        failure={failure.notice}
        note={isLoading || form.hasNoService ? null : <FormattedMessage {...note} />}
        closeOnly={form.hasNoService ? <FormattedMessage {...messages.close} /> : undefined}
        submitIcon={<PlusIcon data-icon="inline-start" />}
        submitLabel={<FormattedMessage {...messages.addSync} />}
        submitDisabled={isLoading}
        pending={create.isPending}
        onSubmit={() => {
          setShowMissing(true);
          if (form.isComplete) create.start(values);
        }}
      >
        {isLoading ? (
          <Spinner />
        ) : form.hasNoService ? (
          <Rows spacing="2u" alignX="start">
            <Text size="small">
              <FormattedMessage {...messages.nothingConnected} />
            </Text>
            <Button type="button" size="sm" render={renderIntegrationsLink({})}>
              <FormattedMessage {...messages.openIntegrations} />
            </Button>
          </Rows>
        ) : (
          <SyncOptions
            form={form}
            disabled={create.isPending}
            showMissing={showMissing}
            renderIntegrationsLink={renderIntegrationsLink}
          />
        )}
      </FormDialog>
      <ConfirmDialog
        open={isDiscardOpen}
        onOpenChange={setIsDiscardOpen}
        title={<FormattedMessage {...messages.discardTitle} />}
        description={<FormattedMessage {...messages.discardDescription} />}
        cancelLabel={<FormattedMessage {...messages.keepEditing} />}
        confirmLabel={<FormattedMessage {...messages.discard} />}
        destructive
        onConfirm={onClose}
      />
    </>
  );
}
