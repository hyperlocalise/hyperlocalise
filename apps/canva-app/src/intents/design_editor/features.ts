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

/**
 * Features that ship in the bundle but stay off in the UI.
 * Mutable so tests can turn one on.
 */
export const FEATURE_FLAGS = {
  /** Translate button: start an AI translation job from the app, then apply it. Hidden for now. */
  aiTranslation: false,
};
