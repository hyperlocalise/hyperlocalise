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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Alert } from "@/components/ui/alert";
import { Rows } from "@/components/ui/layout/rows";
import { observer } from "mobx-react-lite";
import { type ReactNode, useId, useState } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { ScrollArea } from "@/components/ui/scroll-area";

import type { ContentEditorCellNotice } from "../project-file/live-sync/content-editor-conflicts-store";
import { useContentEditorRefusedSaves } from "../project-file/content-editor-refused-saves";
import { useContentEditorLiveSync } from "../project-file/live-sync/content-editor-live-sync-context";
import { contentEditorConflictNoticeMessages as messages } from "./content-editor-conflict-notice.messages";

/**
 * Under a translation input: what someone else did to its string while the person was working on
 * it. The input keeps the person's text until they choose.
 */
export const ContentEditorConflictNotice = observer(function ContentEditorConflictNotice({
  segmentIds,
  targetLocale,
}: {
  segmentIds: readonly string[];
  targetLocale: string;
}) {
  // Reads the store through a method: the React Compiler would cache its answer.
  "use no memo";
  const liveSync = useContentEditorLiveSync();
  const refusedSaves = useContentEditorRefusedSaves();
  const conflicts = liveSync ? liveSync.edits.conflicts : refusedSaves?.conflicts;
  const notice = conflicts?.noticeOn(segmentIds, targetLocale);
  if (!notice) return null;
  return notice.kind === "deleted" ? (
    <DeletedNotice notice={notice} />
  ) : (
    <ChangedNotice key={`${notice.segmentId}:${notice.kind}`} notice={notice} />
  );
});

function NoticeFrame({ children }: { children: ReactNode }) {
  return (
    <Box paddingTop="0.5u" data-testid="content-editor-conflict-notice">
      <Alert announce="static" intent="warning" size="compact">
        <Rows spacing="1u" textSize="xsmall" textTone="content">
          {children}
        </Rows>
      </Alert>
    </Box>
  );
}

const DeletedNotice = observer(function DeletedNotice({
  notice,
}: {
  notice: ContentEditorCellNotice;
}) {
  "use no memo";
  const intl = useIntl();
  const text = useContentEditorLiveSync()?.edits.conflicts.unsavedText(notice);
  return (
    <NoticeFrame>
      <Text role="alert" wrapStyle="pretty" size="inherit">
        {intl.formatMessage(text ? messages.deletedWithText : messages.deleted)}
      </Text>
      {text ? (
        <Box>
          <CopyButton value={text} size="xs">
            {intl.formatMessage(messages.copyMine)}
          </CopyButton>
        </Box>
      ) : null}
    </NoticeFrame>
  );
});

function ChangedNotice({
  notice,
}: {
  notice: Extract<ContentEditorCellNotice, { theirs: string }>;
}) {
  const intl = useIntl();
  const liveSync = useContentEditorLiveSync();
  const refusedSaves = useContentEditorRefusedSaves();
  const labelId = useId();
  const [isOpen, setIsOpen] = useState(notice.kind === "conflict");
  const [isSaving, setIsSaving] = useState(false);
  const failure = useFailureNotice();

  const keepMine = async () => {
    failure.clear();
    setIsSaving(true);
    const title = intl.formatMessage(messages.keepFailed);
    try {
      const isKept = await liveSync?.keepMine(notice);
      if (!isKept) failure.show(title);
    } catch (error) {
      // The QA checks say why the text may not be saved.
      failure.show(title, error);
    }
    setIsSaving(false);
  };

  let message = intl.formatMessage(messages.changed);
  if (!liveSync) {
    message = intl.formatMessage(messages.conflictSaveAgain);
  } else if (notice.kind === "conflict") {
    message = notice.changedBy
      ? intl.formatMessage(messages.conflictBy, { name: notice.changedBy })
      : intl.formatMessage(messages.conflict);
  }

  return (
    <NoticeFrame>
      <Text
        role={notice.kind === "conflict" ? "alert" : "status"}
        wrapStyle="pretty"
        size="inherit"
      >
        {message}
      </Text>
      {isOpen ? (
        <Box role="group" aria-labelledby={labelId}>
          <Text id={labelId} tone="subtle" size="inherit">
            {intl.formatMessage(messages.savedText)}
          </Text>
          <ScrollArea maxHeight="small">
            <Text
              dir="auto"
              lang={notice.targetLocale}
              size="small"
              breakBehavior="word"
              preserveWhitespace
            >
              {notice.theirs || intl.formatMessage(messages.emptyText)}
            </Text>
          </ScrollArea>
        </Box>
      ) : null}
      <Row spacing="0.5u" wrap="wrap" constrainChildren={false} width="auto">
        {isOpen ? (
          <>
            {liveSync ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={isSaving}
                onClick={() => void keepMine()}
              >
                {intl.formatMessage(messages.keepMine)}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={isSaving}
              onClick={() => (liveSync ?? refusedSaves)?.takeTheirs(notice)}
            >
              {intl.formatMessage(messages.takeTheirs)}
            </Button>
          </>
        ) : null}
        {notice.kind === "changed" ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            {intl.formatMessage(isOpen ? messages.hideNew : messages.viewNew)}
          </Button>
        ) : null}
      </Row>
      {failure.notice}
    </NoticeFrame>
  );
}
