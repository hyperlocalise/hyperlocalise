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
import { createContext, useContext, type ReactNode } from "react";

import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

import { GUIDELINE_LIMIT_CHECK_ID } from "./guideline-check-rules";

const GuidelineLimitContext = createContext<ReactNode>(null);

/**
 * What takes the place of a guideline check that didn't run, because the plan has none left: when
 * there are more, and what this person can do. Without it, the check only says that it didn't run.
 */
export const GuidelineLimitProvider = GuidelineLimitContext.Provider;

/** The words for `check`, when it stands for one that the plan had no room for. */
export function useGuidelineLimit(check: ContentEditorFormatCheck): ReactNode {
  const words = useContext(GuidelineLimitContext);
  return check.id === GUIDELINE_LIMIT_CHECK_ID ? words : null;
}
