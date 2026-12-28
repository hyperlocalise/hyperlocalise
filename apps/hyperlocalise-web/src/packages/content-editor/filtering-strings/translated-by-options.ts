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
import type { ReactNode } from "react";

/** A member or a job that translations can come from. */
export type TranslatedByOption = {
  qualifier: string;
  label: string;
  /** Set for a member, whose avatar goes before the name. */
  person?: { userId: string; avatarUrl: string | null };
};

/**
 * Loads the members and jobs while its result is on the page, so the app asks for them only once
 * somebody opens the filter or has it on.
 */
export type RenderTranslatedByOptions = (
  children: (options: readonly TranslatedByOption[], isLoading: boolean) => ReactNode,
) => ReactNode;
