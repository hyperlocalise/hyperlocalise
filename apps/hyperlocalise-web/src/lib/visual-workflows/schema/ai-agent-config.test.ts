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

import { visualNodeConfigSchema } from "./definition-schema";

describe("ai.agent configuration", () => {
  it("accepts reading a repository without the fetch tool", () => {
    const result = visualNodeConfigSchema.safeParse({
      kind: "ai.agent",
      prompt: "Summarize the change.",
      tools: ["github_repository", "search_glossary"],
      githubInstallationRepositoryId: "repo_1",
    });

    expect(result.success).toBe(true);
  });

  it("rejects reading a repository and fetching URLs in the same step", () => {
    const result = visualNodeConfigSchema.safeParse({
      kind: "ai.agent",
      prompt: "Summarize the change.",
      tools: ["github_repository", "fetch_url"],
      githubInstallationRepositoryId: "repo_1",
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain("ai_agent_tools_conflict");
  });
});
