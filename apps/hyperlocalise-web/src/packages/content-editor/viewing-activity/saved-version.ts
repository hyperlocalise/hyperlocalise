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
import type { TranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";

/** Who can save a version or make a change. */
export type ActivityActorKind = "user" | "agent" | "api_key" | "system";

/** One saved version of a translation. */
export type SavedVersion = {
  id: string;
  text: string;
  status: string;
  /** How the version was made. */
  provenance: "manual" | "translation_job" | "import" | "agent";
  /** Whether a machine or a person wrote this version's text. */
  origin: TranslationOrigin;
  /** The job that wrote it. */
  sourceJobId?: string | null;
  /** What other strings changed with it share, such as a job or a save of identical strings. */
  operationId: string | null;
  restoredFromRevisionId: string | null;
  /** True for the version the translation holds now. */
  isCurrent: boolean;
  createdAt: string;
  actor: { kind: ActivityActorKind; displayName: string; userId: string | null };
};
