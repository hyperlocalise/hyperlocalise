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
import { command, Sandbox as MockSandbox, setupSandbox } from "@vercel/sandbox-mock";

import { checksForBrowser, renderPages, rendersPages } from "./audit-browser";
import { download } from "./download";
import { cloneRepository, runGit } from "./git";
import { runHyperlocaliseCli, runInContainer, shellQuote } from "./hyperlocalise-cli";

export * from "@vercel/sandbox-mock";

/** The mock ignores a repository given as the `source`, so it is cloned here. */
export class Sandbox extends MockSandbox {
  static override async create(params?: Parameters<typeof MockSandbox.create>[0]) {
    const source = params?.source;
    if (source?.type !== "git") {
      return super.create(params);
    }
    // Cloned first, as a sandbox whose repository cannot be cloned does not start.
    const files = await cloneRepository(source);
    const sandbox = await super.create({ ...params, source: undefined });
    await sandbox.writeFiles(files);
    return sandbox;
  }
}

setupSandbox(
  command("hl", runHyperlocaliseCli),
  command("hyperlocalise", runHyperlocaliseCli),
  command("git", runGit),
  // The mock has no network. The email agent gets the files people send with it.
  command("curl", download),
  // The mock's own `bash` takes `-lc` for a file name.
  command("bash", ([flag = "", ...rest], context) => {
    const { exec } = context;
    if (flag !== "-lc" && flag !== "-c") {
      return exec!("source", [flag, ...rest].map(shellQuote));
    }
    // After the script come its name and then $1, $2 and so on.
    const [script = "", , ...args] = rest;
    // `hl` runs in this container, so QA's check for Hunspell and its dictionaries does too.
    if (script.includes("hunspell_baked_dictionaries_ready")) {
      return runInContainer("bash", ["-c", script]);
    }
    // The website audit reads pages in a browser, which the mock does not have.
    if (checksForBrowser(script)) {
      return {};
    }
    if (rendersPages(script)) {
      return renderPages(context);
    }
    return exec!(args.length > 0 ? `set -- ${args.map(shellQuote).join(" ")}\n${script}` : script);
  }),
  // The app resolves a path with `realpath -m` before it writes a file there. The mock has no
  // `realpath`, and its `readlink -f` accepts a missing path too.
  command("realpath", (args, { exec }) => exec!("readlink", ["-f", "--", args.at(-1) ?? ""])),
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
