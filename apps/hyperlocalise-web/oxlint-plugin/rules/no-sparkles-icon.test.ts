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

describe("hyperlocalise/no-sparkles-icon", () => {
  it("allows the unicorn, icons that name the action, and copy that mentions sparkles", () => {
    expect(
      lint(
        "no-sparkles-icon",
        `import { TranslateIcon } from "@phosphor-icons/react";
        import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
        const label = "Add some sparkle to the release notes";
        const icon = <UnicornIcon />;`,
      ),
    ).toEqual([]);
  });

  it("reports sparkle imports from every icon entry point we use", () => {
    expect(
      lint(
        "no-sparkles-icon",
        `import { SparkleIcon } from "@phosphor-icons/react";
        import { SparkleIcon as Magic } from "@phosphor-icons/react/ssr";
        import { Sparkles, WandSparklesIcon } from "lucide-react";`,
      ),
    ).toHaveLength(4);
  });

  it("reports the sparkle icon-map key", () => {
    expect(lint("no-sparkles-icon", `const icon = <Icon name="sparkle" />;`)).toHaveLength(1);
  });
});
