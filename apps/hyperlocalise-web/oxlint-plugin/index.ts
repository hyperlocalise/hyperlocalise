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
import { definePlugin } from "@oxlint/plugins";

import noSparklesIcon from "./rules/no-sparkles-icon.ts";
import requireCenteredScrollGutter from "./rules/require-centered-scroll-gutter.ts";

// Our own UI rules, shared in spirit with Iris's tools/oxlint-plugin-iris.
export default definePlugin({
  meta: { name: "hyperlocalise" },
  rules: {
    "no-sparkles-icon": noSparklesIcon,
    "require-centered-scroll-gutter": requireCenteredScrollGutter,
  },
});
