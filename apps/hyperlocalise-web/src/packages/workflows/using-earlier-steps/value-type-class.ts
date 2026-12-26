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
import type { WorkflowValueType } from "@/lib/visual-workflows/schema/types";

/** The colour of each type of value, on the ports of a step and beside a setting. */
export const VALUE_TYPE_CLASS: Record<WorkflowValueType, string> = {
  string: "text-category-1",
  number: "text-category-5",
  boolean: "text-category-2",
  object: "text-category-6",
  array: "text-category-3",
  unknown: "text-muted-foreground",
};
