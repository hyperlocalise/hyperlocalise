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
import type { CommandHandlerContext, CommandResponse } from "@vercel/sandbox-mock";

import { execOrThrow, shellQuote } from "./hyperlocalise-cli";

/** `curl -fsSL -o <file> <url>`, the one form the app uses in a sandbox that may download. */
export async function download(
  args: string[],
  { exec }: CommandHandlerContext,
): Promise<CommandResponse> {
  if (!exec) {
    throw new Error("the sandbox mock did not provide exec");
  }
  const [flags, output, file, url, ...rest] = args;
  if (flags !== "-fsSL" || output !== "-o" || !file || !url || rest.length > 0) {
    throw new Error(`the sandbox mock does not support curl ${args.join(" ")}`);
  }
  const response = await fetch(url);
  if (!response.ok) {
    return {
      stdout: "",
      stderr: `curl: (22) The requested URL returned error: ${response.status}\n`,
      exitCode: 22,
    };
  }
  const content = Buffer.from(await response.arrayBuffer()).toString("base64");
  await execOrThrow(exec, `printf %s '${content}' | base64 -d > ${shellQuote(file)}`);
  return { stdout: "", stderr: "", exitCode: 0 };
}
