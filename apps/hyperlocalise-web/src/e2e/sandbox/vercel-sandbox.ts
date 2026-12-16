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
 * Stands in for `@vercel/sandbox` in the Docker e2e image, where `next.config.ts` aliases the
 * package to this file. Vercel's official mock keeps sandboxes in memory, so no Vercel login is
 * needed. Its shell only simulates common commands, so the hooks below add what the app relies on.
 */
import { command, setupSandbox } from "@vercel/sandbox-mock";

import { runHyperlocaliseCli, shellQuote } from "./hyperlocalise-cli";

export * from "@vercel/sandbox-mock";

setupSandbox(
  command("hl", runHyperlocaliseCli),
  command("hyperlocalise", runHyperlocaliseCli),
  // The mock's own `bash` takes `-lc` for a file name.
  command("bash", ([flag = "", ...rest], { exec }) =>
    flag === "-lc" || flag === "-c"
      ? exec!(rest[0] ?? "")
      : exec!("source", [flag, ...rest].map(shellQuote)),
  ),
  // Sandbox creation runs an installer that downloads tools. The mock has no network, and `hl` is
  // hooked above.
  command("sh", ([flag = "", ...rest], { exec }) => {
    if (flag !== "-c") {
      return exec!("source", [flag, ...rest].map(shellQuote));
    }
    const script = rest[0] ?? "";
    return script.includes("install_hyperlocalise_from_github_release") ? {} : exec!(script);
  }),
);
