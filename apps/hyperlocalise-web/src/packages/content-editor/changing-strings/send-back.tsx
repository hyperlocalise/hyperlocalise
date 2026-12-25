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
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { isComposing } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Rows } from "@/components/ui/layout/rows";
import { Textarea } from "@/components/ui/textarea";
import { useContentEditorResults } from "@/packages/content-editor/showing-results/use-results";

import { contentEditorSegmentSendBackMessages as messages } from "./send-back.messages";

/** Go-svc's limit on a string comment, which the reason becomes. */
const SEND_BACK_REASON_MAX_LENGTH = 16_384;

export type ContentEditorSendBackInput = { externalStringId: string; reason: string };

export type SendBackResult = {
  /** Who was told: the string's last human translator, or nobody. */
  notifiedUserIds: readonly string[];
  /** The translator's done task that opened again, if one did. */
  reopenedJobId?: string | null;
};

export type SendBackTarget = Pick<
  ContentEditorSegment,
  "id" | "targetText" | "status" | "isLocked" | "contentKind"
>;

export type ContentEditorSegmentSendBack = {
  /** The string is translated text this reviewer may send back to its translator. */
  canSendBack: (segment: SendBackTarget) => boolean;
  /** Opens the dialog that asks for the reason. */
  requestSendBack: (segment: SendBackTarget) => void;
  isPending: boolean;
};

const ContentEditorSegmentSendBackContext = createContext<ContentEditorSegmentSendBack | null>(
  null,
);

/** Send back, where the workspace offers it; null elsewhere. */
export function useContentEditorSegmentSendBack() {
  return useContext(ContentEditorSegmentSendBackContext);
}

/** Whether a string can go back: translated text, not locked, not a whole image or video. */
export function isSendBackTarget(segment: SendBackTarget): boolean {
  return (
    segment.status !== "pending" &&
    segment.status !== "skipped" &&
    segment.targetText.trim() !== "" &&
    !segment.isLocked &&
    (segment.contentKind === undefined || segment.contentKind === "text")
  );
}

/** What the string says after a send back: who was told, and whether their done task opened again. */
export function sentBackMessage(response: SendBackResult) {
  if (response.notifiedUserIds.length === 0) {
    return messages.sentBackNobodyNotified;
  }
  return response.reopenedJobId ? messages.sentBackTaskReopened : messages.sentBack;
}

/** Offers "Send back to translator" on the open file's strings to people who can approve. */
export function ContentEditorSegmentSendBackProvider({
  enabled,
  isPending,
  onSendBack,
  children,
}: {
  /** This person may approve the queue's language in a native project. */
  enabled: boolean;
  isPending: boolean;
  onSendBack: (input: ContentEditorSendBackInput) => Promise<SendBackResult>;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<SendBackTarget | null>(null);

  const canSendBack = useCallback(
    (segment: SendBackTarget) => enabled && isSendBackTarget(segment),
    [enabled],
  );

  const value = useMemo<ContentEditorSegmentSendBack | null>(
    () =>
      enabled
        ? {
            canSendBack,
            isPending,
            requestSendBack: (segment) => {
              if (canSendBack(segment)) {
                setTarget(segment);
              }
            },
          }
        : null,
    [canSendBack, enabled, isPending],
  );

  return (
    <ContentEditorSegmentSendBackContext.Provider value={value}>
      {children}
      {target ? (
        <ContentEditorSegmentSendBackDialog
          key={target.id}
          externalStringId={target.id}
          isPending={isPending}
          onClose={() => setTarget(null)}
          onSendBack={onSendBack}
        />
      ) : null}
    </ContentEditorSegmentSendBackContext.Provider>
  );
}

/** Asks the reviewer why the string goes back, then sends it. */
export function ContentEditorSegmentSendBackDialog({
  externalStringId,
  isPending,
  onClose,
  onSendBack,
}: {
  externalStringId: string;
  isPending: boolean;
  onClose: () => void;
  onSendBack: (input: ContentEditorSendBackInput) => Promise<SendBackResult>;
}) {
  const intl = useIntl();
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  const failure = useFailureNotice();
  const results = useContentEditorResults();
  const canSubmit = trimmed !== "" && !isPending;

  const submit = async () => {
    if (!canSubmit) {
      return;
    }
    failure.clear();
    try {
      const response = await onSendBack({ externalStringId, reason: trimmed });
      onClose();
      results.showOnString(externalStringId, {
        title: intl.formatMessage(sentBackMessage(response)),
      });
    } catch (error) {
      failure.show(intl.formatMessage(messages.failedToSendBack), error);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) {
          onClose();
        }
      }}
    >
      <DialogContent size="lg" data-testid="content-editor-send-back-dialog">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.dialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.dialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <Rows spacing="1u">
            <Label htmlFor={reasonId}>
              <FormattedMessage {...messages.reasonLabel} />
            </Label>
            <Textarea
              id={reasonId}
              autoFocus
              required
              rows={4}
              maxLength={SEND_BACK_REASON_MAX_LENGTH}
              value={reason}
              placeholder={intl.formatMessage(messages.reasonPlaceholder)}
              onChange={(event) => setReason(event.target.value)}
              onKeyDown={(event) => {
                if (isComposing(event)) return;
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  void submit();
                }
              }}
            />
          </Rows>
          {failure.notice}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button type="submit" pending={isPending} disabled={!canSubmit}>
              <FormattedMessage {...messages.confirm} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
