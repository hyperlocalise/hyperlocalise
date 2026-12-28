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

/** Why something couldn't be loaded, with a way to try again. */
export type LoadFailure = { reason: string; retrying: boolean; onRetry: () => void };

/** What a dialog with the settings of a file gets from the app, which loads and saves them. */
export type FileSettingsDialogProps<Settings, Saved = Settings> = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Null until they are loaded. */
  settings: Settings | null;
  /** Why they couldn't be loaded. */
  loadFailure?: LoadFailure | null;
  saving?: boolean;
  /** Why they couldn't be saved, as the `notice` of `useFailureNotice`. */
  failure?: ReactNode;
  onSave: (settings: Saved) => void;
};
