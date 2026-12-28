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
"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { OperationProgress } from "@/components/ui/operation-progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  bulkSelectionResult,
  SelectionResultNotice,
  useSelectionResult,
} from "@/components/ui/selection-result";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { useViewOnly } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import { useBulkRun } from "@/hooks/use-bulk-run";

import { googleDriveFolderManagementMessages } from "./google-drive-folder-management.messages";
import type { GoogleDriveTreeToggleChange } from "./google-drive-folder-tree";

export type SelectedGoogleDriveFolder = {
  folderId: string;
  name: string;
  pathLabel: string;
  /** Null for My Drive. */
  driveId: string | null;
};

export type GoogleDriveFolder = SelectedGoogleDriveFolder & { id: string };

type FolderChange = {
  select: GoogleDriveTreeToggleChange[];
  unselect: GoogleDriveTreeToggleChange[];
};

/**
 * Chooses which folders and files of Google Drive the workspace may use. Inside `ViewOnlyFields` it
 * lists the connected ones only, because there is nothing to choose.
 */
export function GoogleDriveFolderManagement({
  folders,
  isLoading,
  isError,
  renderTree,
  onAddFolder,
  onFoldersAdded,
  onRemoveFolder,
}: {
  /** The ones that are connected. */
  folders: readonly GoogleDriveFolder[];
  isLoading: boolean;
  isError: boolean;
  /** A `GoogleDriveFolderTree` to choose from. */
  renderTree: (tree: {
    disabled: boolean;
    showTranslations: boolean;
    selectedDriveIds: Set<string>;
    lockedDriveIds: Set<string>;
    onToggle: (change: FolderChange) => void;
  }) => ReactNode;
  /** Adds one. Rejects with the reason. */
  onAddFolder: (folder: SelectedGoogleDriveFolder) => Promise<void>;
  /** After all of them, also when some failed. */
  onFoldersAdded: () => void;
  /** Rejects with the reason. */
  onRemoveFolder: (id: string) => Promise<void>;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  const failure = useFailureNotice();
  const [showTranslations, setShowTranslations] = useState(false);
  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<string>>(new Set());
  const [selectedMeta, setSelectedMeta] = useState<
    Map<string, Omit<SelectedGoogleDriveFolder, "folderId">>
  >(new Map());

  const connectedFolderIds = useMemo(
    () => new Set(folders.map((folder) => folder.folderId)),
    [folders],
  );

  const toggleFolderSelection = useCallback((change: FolderChange) => {
    setSelectedFolderIds((current) => {
      const next = new Set(current);
      for (const item of change.unselect) {
        next.delete(item.node.id);
      }
      for (const item of change.select) {
        if (!item.node.selectable) {
          continue;
        }
        next.add(item.node.id);
      }
      return next;
    });
    setSelectedMeta((meta) => {
      const copy = new Map(meta);
      for (const item of change.unselect) {
        copy.delete(item.node.id);
      }
      for (const item of change.select) {
        if (!item.node.selectable) {
          continue;
        }
        copy.set(item.node.id, {
          name: item.node.name,
          pathLabel: item.pathLabel,
          driveId: item.node.driveId,
        });
      }
      return copy;
    });
  }, []);

  const addRun = useBulkRun<"add">();
  const addResult = useSelectionResult();
  const isAdding = addRun.isRunning;

  const addFolders = async (selection: readonly SelectedGoogleDriveFolder[]) => {
    addResult.clear();
    const result = await addRun.run("add", {
      items: selection,
      run: ([folder]) => onAddFolder(folder),
    });
    // Only what was added leaves the selection, so Add folders sends the rest.
    const addedIds = new Set(result.succeeded.map((folder) => folder.folderId));
    setSelectedFolderIds((current) => new Set([...current].filter((id) => !addedIds.has(id))));
    setSelectedMeta((current) => new Map([...current].filter(([id]) => !addedIds.has(id))));
    onFoldersAdded();

    const shown = bulkSelectionResult(intl, result, {
      success: (count) =>
        intl.formatMessage(googleDriveFolderManagementMessages.addDone, { count }),
      partial: ({ succeeded, total }) =>
        intl.formatMessage(googleDriveFolderManagementMessages.addPartial, {
          succeeded,
          total,
        }),
      failure: () => intl.formatMessage(googleDriveFolderManagementMessages.addFailed),
      stopped: ({ succeeded, total }) =>
        intl.formatMessage(googleDriveFolderManagementMessages.addStopped, { succeeded, total }),
      onRetry: (failed) => void addFolders(failed),
    });
    if (shown) addResult.show(shown);
  };

  const selectedFolders = [...selectedFolderIds].flatMap(
    (folderId): SelectedGoogleDriveFolder[] => {
      const meta = selectedMeta.get(folderId);
      return meta && !connectedFolderIds.has(folderId) ? [{ folderId, ...meta }] : [];
    },
  );

  const removeFolder = useAction({
    onStart: failure.clear,
    run: onRemoveFolder,
    onFail: (_id, error) =>
      failure.show(intl.formatMessage(googleDriveFolderManagementMessages.removeFailed), error),
  });

  const connected = (
    <Rows spacing="2u">
      <TypographyP size="small" weight="medium">
        <FormattedMessage {...googleDriveFolderManagementMessages.connectedFoldersTitle} />
      </TypographyP>
      {isLoading ? (
        <Skeleton shape="control" height={40} />
      ) : isError ? (
        <TypographyP size="small" tone="critical">
          <FormattedMessage {...googleDriveFolderManagementMessages.browseFailed} />
        </TypographyP>
      ) : folders.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage
            {...(viewOnly
              ? googleDriveFolderManagementMessages.noFolders
              : googleDriveFolderManagementMessages.emptyFolders)}
          />
        </TypographyP>
      ) : (
        <ScrollArea maxHeight="medium">
          <Rows spacing="1u">
            {folders.map((folder) => (
              <Box
                key={folder.id}
                display="flex"
                alignY="center"
                alignX="spaceBetween"
                spacing="1u"
                borderRadius="medium"
                border="standard"
                padding="1u"
              >
                <Box minWidth="0">
                  <TypographyP size="small">{folder.pathLabel}</TypographyP>
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage
                      {...(folder.driveId
                        ? googleDriveFolderManagementMessages.sharedDrive
                        : googleDriveFolderManagementMessages.myDrive)}
                    />
                  </TypographyP>
                </Box>
                {viewOnly ? null : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isAdding || removeFolder.isPending}
                    onClick={() => removeFolder.start(folder.id)}
                  >
                    <FormattedMessage {...googleDriveFolderManagementMessages.removeFolder} />
                  </Button>
                )}
              </Box>
            ))}
          </Rows>
        </ScrollArea>
      )}
      {failure.notice}
    </Rows>
  );
  if (viewOnly) return connected;

  return (
    <Columns spacing="2u" alignY="stretch" collapseBelow="medium">
      <Column width="1/2">
        <Rows spacing="2u">
          <TypographyP size="small" weight="medium">
            <FormattedMessage {...googleDriveFolderManagementMessages.browseFoldersTitle} />
          </TypographyP>
          {renderTree({
            disabled: isAdding,
            showTranslations,
            selectedDriveIds: selectedFolderIds,
            lockedDriveIds: connectedFolderIds,
            onToggle: toggleFolderSelection,
          })}
          <Row spacing="1u" alignY="center">
            <Checkbox
              id="show-translated-drive-files"
              checked={showTranslations}
              onCheckedChange={(checked) => setShowTranslations(checked === true)}
            />
            <Label htmlFor="show-translated-drive-files">
              <FormattedMessage {...googleDriveFolderManagementMessages.showTranslatedFiles} />
            </Label>
          </Row>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            pending={isAdding}
            disabled={selectedFolders.length === 0}
            onClick={() => void addFolders(selectedFolders)}
          >
            <FormattedMessage {...googleDriveFolderManagementMessages.addFolders} />
          </Button>
          {addRun.progress && addRun.progress.total > 1 ? (
            <OperationProgress
              label={<FormattedMessage {...googleDriveFolderManagementMessages.adding} />}
              {...addRun.progress}
              onStop={addRun.stop}
              isStopping={addRun.isStopping}
            />
          ) : null}
          {addResult.shown ? (
            <SelectionResultNotice result={addResult.shown} onDismiss={addResult.clear} />
          ) : null}
        </Rows>
      </Column>
      <Column width="1/2">{connected}</Column>
    </Columns>
  );
}
