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
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

// oxlint comes in through vite-plus, so resolve it from there.
const oxlintBin = join(
  dirname(
    createRequire(createRequire(import.meta.url).resolve("vite-plus/package.json")).resolve(
      "oxlint/package.json",
    ),
  ),
  "bin",
  "oxlint",
);
const pluginPath = fileURLToPath(new URL("../index.ts", import.meta.url));

/** The rule's reports for `source`, one per line. */
function lint(source: string) {
  const dir = mkdtempSync(join(tmpdir(), "hl-oxlint-"));
  try {
    const file = join(dir, "example.tsx");
    const config = join(dir, ".oxlintrc.json");
    writeFileSync(file, source);
    writeFileSync(
      config,
      JSON.stringify({
        jsPlugins: [pluginPath],
        rules: { "hyperlocalise/no-sparkles-icon": "error" },
      }),
    );
    const result = spawnSync(
      process.execPath,
      [oxlintBin, "-c", config, "--format", "unix", file],
      { cwd: dir, encoding: "utf8" },
    );
    if (result.status !== 0 && result.status !== 1) {
      throw new Error(`oxlint exited ${result.status}: ${result.stderr || result.stdout}`);
    }
    return result.stdout.split("\n").filter((line) => line.includes("(no-sparkles-icon)"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("hyperlocalise/no-sparkles-icon", () => {
  it("allows the unicorn, icons that name the action, and copy that mentions sparkles", () => {
    expect(
      lint(`import { TranslateIcon } from "@phosphor-icons/react";
        import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
        const label = "Add some sparkle to the release notes";
        const icon = <UnicornIcon />;`),
    ).toEqual([]);
  });

  it("reports sparkle imports from every icon entry point we use", () => {
    expect(
      lint(`import { SparkleIcon } from "@phosphor-icons/react";
        import { SparkleIcon as Magic } from "@phosphor-icons/react/ssr";
        import { Sparkles, WandSparklesIcon } from "lucide-react";`),
    ).toHaveLength(4);
  });

  it("reports the sparkle icon-map key", () => {
    expect(lint(`const icon = <Icon name="sparkle" />;`)).toHaveLength(1);
  });
});
