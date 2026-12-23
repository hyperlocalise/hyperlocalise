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
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useIntl } from "react-intl";

import type { ContentEditorStaleFile } from "@/components/content-editor/shared/content-editor-file-save";
import { Text } from "@/components/ui/typography";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";

import { contentEditorConflictNoticeMessages } from "./content-editor-conflict-notice.messages";
import { contentEditorStaleFileNoticeMessages as messages } from "./content-editor-stale-file-notice.messages";

/**
 * Over a file whose save was refused because someone else saved it first. The person's edits stay
 * on screen, unsaved, until they choose.
 */
export function ContentEditorStaleFileNotice({
  staleFile,
  onKeepMine,
  onTakeTheirs,
}: {
  staleFile: ContentEditorStaleFile;
  onKeepMine: () => Promise<void>;
  onTakeTheirs: () => void;
}) {
  const intl = useIntl();
  const [isSaving, setIsSaving] = useState(false);

  const keepMine = async () => {
    setIsSaving(true);
    try {
      await onKeepMine();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Alert
      data-testid="content-editor-stale-file-notice"
      announce="urgent"
      intent="warning"
      placement="banner"
    >
      <AlertDescription spacing="1u">
        <Text tagName="span" size="inherit">
          {staleFile.paragraphCount === undefined
            ? intl.formatMessage(messages.fileChanged)
            : intl.formatMessage(messages.paragraphsChanged, { count: staleFile.paragraphCount })}
        </Text>
        <Row spacing="0.5u" wrap="wrap" constrainChildren={false} width="auto">
          <Button
            type="button"
            variant="outline"
            size="xs"
            pending={isSaving}
            onClick={() => void keepMine()}
          >
            {intl.formatMessage(contentEditorConflictNoticeMessages.keepMine)}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={isSaving}
            onClick={onTakeTheirs}
          >
            {intl.formatMessage(contentEditorConflictNoticeMessages.takeTheirs)}
          </Button>
          {staleFile.theirsSrc ? (
            <Button variant="ghost" size="xs" render={<a href={staleFile.theirsSrc} download />}>
              <DownloadSimpleIcon data-icon="inline-start" aria-hidden />
              {intl.formatMessage(messages.downloadTheirs)}
            </Button>
          ) : null}
        </Row>
      </AlertDescription>
    </Alert>
  );
}
