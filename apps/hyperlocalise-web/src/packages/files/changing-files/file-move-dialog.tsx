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
import { useMemo, useState, type ReactNode } from "react";
import { FloppyDiskIcon, FolderIcon, FolderPlusIcon, HouseIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OptionInput, OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";

import { fileMoveDialogMessages as messages } from "./file-move-dialog.messages";
import { folderOfPath, foldersOfPaths, pathInFolder } from "./file-folders";

/** Renames a file, or moves it to another folder. A folder that isn't there yet is made. */
export function FileMoveDialog({
  open,
  onOpenChange,
  sourcePath,
  filename,
  otherPaths,
  pending = false,
  failure,
  onMove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where the file is now. */
  sourcePath: string;
  filename: string;
  /** The files of the project, for the folders to choose from. */
  otherPaths: readonly string[];
  pending?: boolean;
  /** Why it couldn't be moved, as the `notice` of `useFailureNotice`. */
  failure?: ReactNode;
  onMove: (newSourcePath: string) => void;
}) {
  const intl = useIntl();
  const [path, setPath] = useState(sourcePath);
  const newPath = path.trim();
  const currentFolder = folderOfPath(sourcePath);
  const chosenFolder = folderOfPath(newPath);
  // The folder it is in now comes first, so that it's in view however many there are.
  const folders = useMemo(
    () => [
      currentFolder,
      ...foldersOfPaths([sourcePath, ...otherPaths]).filter((folder) => folder !== currentFolder),
    ],
    [currentFolder, otherPaths, sourcePath],
  );
  const isNewFolder = !folders.includes(chosenFolder);

  const pathLabel = intl.formatMessage(messages.pathLabel);
  const folderLabel = intl.formatMessage(messages.folderLabel);
  const nameOf = (folder: string) => folder || intl.formatMessage(messages.topFolder);
  const iconOf = (folder: string) =>
    folder ? <FolderIcon aria-hidden /> : <HouseIcon aria-hidden />;

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!pending) onOpenChange(nextOpen);
      }}
      title={<FormattedMessage {...messages.title} values={{ filename }} />}
      description={<FormattedMessage {...messages.description} />}
      showDescription
      submitLabel={<FormattedMessage {...messages.confirm} />}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitDisabled={newPath === sourcePath}
      hasChanges={newPath !== sourcePath}
      pending={pending}
      failure={failure}
      onSubmit={() => onMove(newPath)}
    >
      <Box>
        <OptionRow label={pathLabel}>
          <OptionInput
            label={pathLabel}
            value={path}
            required={intl.formatMessage(messages.pathRequired)}
            width="full"
            dir="ltr"
            maxLength={2048}
            autoFocus
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            disabled={pending}
            onValueChange={setPath}
          />
        </OptionRow>
        <OptionRow
          label={folderLabel}
          help={isNewFolder ? <FormattedMessage {...messages.newFolderHint} /> : null}
        >
          <PropertyMenu
            name={folderLabel}
            value={<MiddleCutText>{nameOf(chosenFolder)}</MiddleCutText>}
            icon={isNewFolder ? <FolderPlusIcon aria-hidden /> : iconOf(chosenFolder)}
            searchPlaceholder={intl.formatMessage(messages.searchFolders)}
            width="2xl"
            showCaret
            disabled={pending}
            groups={[
              {
                id: "folders",
                options: folders.map((folder) => ({
                  value: folder || "/",
                  label: nameOf(folder),
                  cutLabel: "middle",
                  icon: iconOf(folder),
                  detail:
                    folder === currentFolder ? (
                      <FormattedMessage {...messages.currentFolder} />
                    ) : undefined,
                  checked: folder === chosenFolder,
                  onSelect: () => setPath(pathInFolder(newPath || sourcePath, folder)),
                })),
              },
            ]}
          />
        </OptionRow>
      </Box>
    </FormDialog>
  );
}
