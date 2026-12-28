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
import type { ReactNode } from "react";

import type { BrowsedFile } from "./browsed-file";

/** Which actions a file allows. An action that is shown but not allowed can say why. */
export type FileCapabilities = {
  canOpenEditor: boolean;
  canTranslateWithAgent: boolean;
  translateDisabledTitle?: string;
  canConfigureSegmentation: boolean;
  canConfigureImportSettings: boolean;
  canUseTranslationAsSource: boolean;
  /** Whether the menu shows Delete file and Rename or move at all. */
  showDeleteFile: boolean;
  canDeleteFile: boolean;
  deleteDisabledTitle?: string;
  canMoveFile: boolean;
  moveDisabledTitle?: string;
};

export const NO_FILE_CAPABILITIES: FileCapabilities = {
  canOpenEditor: false,
  canTranslateWithAgent: false,
  canConfigureSegmentation: false,
  canConfigureImportSettings: false,
  canUseTranslationAsSource: false,
  showDeleteFile: false,
  canDeleteFile: false,
  canMoveFile: false,
};

/** What a file's "..." menu offers. An action without a handler is left out. */
export type FileActions<File extends BrowsedFile = BrowsedFile> = {
  /** Leave it out where the menu has none of the actions that depend on the file. */
  capabilitiesOf?: (file: File) => FileCapabilities;
  /** Wraps an action that uses AI, so the app can leave it out or offer a plan with AI instead. */
  renderAiAction?: (action: ReactNode) => ReactNode;
  /** Opens the file in the Content Editor. Leave out where the editor is already open. */
  onViewStrings?: (file: File) => void;
  onTranslateFile?: (file: File) => void;
  onImportFile?: (file: File) => void;
  onDownloadFile?: (file: File) => void;
  onSegmentationSettings?: (file: File) => void;
  onMessageFormatSettings?: (file: File) => void;
  onImportSettings?: (file: File) => void;
  onUseTranslationAsSource?: (file: File) => void;
  onMoveFile?: (file: File) => void;
  onDeleteFile?: (file: File) => void;
  /** Hides a native file from the editor's files panel for everyone, or brings it back. */
  onSetFileHidden?: (file: File, hidden: boolean) => void;
};
