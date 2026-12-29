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
import { describe, expect, it } from "vite-plus/test";

import { lint } from "../test/lint.ts";

const rule = "no-hand-made-reorder";

describe("hyperlocalise/no-hand-made-reorder", () => {
  it.each([
    'const a = { defaultMessage: "Move up" };',
    'const a = { defaultMessage: "Move {name} down" };',
    'import { Reorder } from "motion/react";',
    'import { createReorder } from "@ui-sdk/core";',
  ])("reports %s", (code) => {
    expect(lint(rule, code)).toHaveLength(1);
  });

  it.each([
    'const a = { defaultMessage: "Move to" };',
    'const a = { defaultMessage: "Move source files up and translations down from a laptop." };',
    'import { motion } from "motion/react";',
    'import { SortableList } from "@/components/ui/sortable-list";',
  ])("allows %s", (code) => {
    expect(lint(rule, code)).toEqual([]);
  });
});
