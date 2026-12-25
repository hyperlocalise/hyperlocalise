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

import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  bulkSelectionResult,
  SelectionResultNotice,
  useSelectionResult,
} from "@/components/ui/selection-result";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";
import { Label } from "@/components/ui/label";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import {
  GoogleDriveFolderTree,
  type GoogleDriveTreeToggleChange,
} from "./google-drive-folder-tree";
import { googleDriveFolderManagementMessages } from "./google-drive-folder-management.messages";

type SelectedFolder = {
  folderId: string;
  name: string;
  pathLabel: string;
  driveId: string | null;
};

export function GoogleDriveFolderManagement({
  organizationSlug,
  disabled,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client, loading: sessionLoading } = useGoSvcClient();
  const [showTranslations, setShowTranslations] = useState(false);
  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<string>>(new Set());
  const [selectedMeta, setSelectedMeta] = useState<Map<string, Omit<SelectedFolder, "folderId">>>(
    new Map(),
  );

  const foldersQuery = useQuery({
    queryKey: ["google-drive-folders", organizationSlug],
    enabled: !sessionLoading,
    queryFn: ({ signal }) => client.googleDrive.listFolders(organizationSlug, { signal }),
  });

  const connectedFolderIds = useMemo(() => {
    return new Set((foldersQuery.data ?? []).map((folder) => folder.folderId));
  }, [foldersQuery.data]);

  const toggleFolderSelection = useCallback(
    (change: {
      select: GoogleDriveTreeToggleChange[];
      unselect: GoogleDriveTreeToggleChange[];
    }) => {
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
    },
    [],
  );

  const addRun = useBulkRun<"add">();
  const addResult = useSelectionResult();
  const isAdding = addRun.isRunning;

  const addFolders = async (folders: readonly SelectedFolder[]) => {
    addResult.clear();
    const result = await addRun.run("add", {
      items: folders,
      run: ([folder]) => client.googleDrive.addFolder(organizationSlug, folder),
    });
    // Only what was added leaves the selection, so Add folders sends the rest.
    const addedIds = new Set(result.succeeded.map((folder) => folder.folderId));
    setSelectedFolderIds((current) => new Set([...current].filter((id) => !addedIds.has(id))));
    setSelectedMeta((current) => new Map([...current].filter(([id]) => !addedIds.has(id))));
    void queryClient.invalidateQueries({ queryKey: ["google-drive-folders", organizationSlug] });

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

  const selectedFolders = [...selectedFolderIds].flatMap((folderId): SelectedFolder[] => {
    const meta = selectedMeta.get(folderId);
    return meta && !connectedFolderIds.has(folderId) ? [{ folderId, ...meta }] : [];
  });

  const removeFolder = useMutation({
    onMutate: failure.clear,
    mutationFn: (folderRecordId: string) =>
      client.googleDrive.deleteFolder(organizationSlug, folderRecordId),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["google-drive-folders", organizationSlug] }),
    onError: (error) => {
      const title = intl.formatMessage(googleDriveFolderManagementMessages.removeFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const connectedFolders = foldersQuery.data ?? [];

  return (
    <Columns spacing="2u" alignY="stretch" collapseBelow="medium">
      <Column width="1/2">
        <Rows spacing="2u">
          <TypographyP size="small" weight="medium">
            <FormattedMessage {...googleDriveFolderManagementMessages.browseFoldersTitle} />
          </TypographyP>
          <GoogleDriveFolderTree
            organizationSlug={organizationSlug}
            disabled={disabled || isAdding}
            showTranslations={showTranslations}
            selectedDriveIds={selectedFolderIds}
            lockedDriveIds={connectedFolderIds}
            onToggle={toggleFolderSelection}
          />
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
            disabled={disabled || selectedFolders.length === 0}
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
      <Column width="1/2">
        <Rows spacing="2u">
          <TypographyP size="small" weight="medium">
            <FormattedMessage {...googleDriveFolderManagementMessages.connectedFoldersTitle} />
          </TypographyP>
          {foldersQuery.isPending ? (
            <Skeleton shape="control" height={40} />
          ) : foldersQuery.isError ? (
            <TypographyP size="small" tone="critical">
              <FormattedMessage {...googleDriveFolderManagementMessages.browseFailed} />
            </TypographyP>
          ) : connectedFolders.length === 0 ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...googleDriveFolderManagementMessages.emptyFolders} />
            </TypographyP>
          ) : (
            <ScrollArea maxHeight="medium">
              <Rows spacing="1u">
                {connectedFolders.map((folder) => (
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
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={disabled || isAdding || removeFolder.isPending}
                      onClick={() => removeFolder.mutate(folder.id)}
                    >
                      <FormattedMessage {...googleDriveFolderManagementMessages.removeFolder} />
                    </Button>
                  </Box>
                ))}
              </Rows>
            </ScrollArea>
          )}
          {failure.notice}
        </Rows>
      </Column>
    </Columns>
  );
}
