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
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { ApiAuthContext } from "@/api/auth/workos";
import { createGoSvcUserClient } from "@/lib/go-svc/go-svc-server-client";

import { registerAutomationMcpTools } from "./automation-tools";
import { registerBranchMcpTools } from "./branch-tools";
import { registerDictionaryMcpTools } from "./dictionary-tools";
import { registerFileMcpTools } from "./file-tools";
import { createFreshStringContextLookup } from "./fresh-string-context";
import { registerGlossaryMcpTools } from "./glossary-tools";
import { registerGuidelineMcpTools } from "./guideline-tools";
import { createHiddenFromAi } from "./hidden-from-ai";
import { registerIssueBoardMcpTools } from "./issue-board-tools";
import { registerProjectMcpTools } from "./project-tools";
import { registerQaMcpTools } from "./qa-tools";
import { createRepeatedCalls } from "./repeated-calls";
import { registerStringMcpTools } from "./string-tools";
import { registerTranslationMemoryMcpTools } from "./translation-memory-tools";
import { registerVisualContextMcpTools } from "./visual-context-tools";
import type { WorkspaceToolRegistry } from "./workspace-tool";

/**
 * The tools that call go-svc as the signed-in person. go-svc decides what they may see and
 * change, so these tools hold no permission checks of their own.
 */
export function registerWorkspaceMcpTools(server: McpServer, auth: ApiAuthContext) {
  const registry: WorkspaceToolRegistry = {
    server,
    organizationSlug: auth.organization.slug ?? null,
    createClient: (organizationSlug) =>
      createGoSvcUserClient({ workosUserId: auth.user.workosUserId, organizationSlug }),
    hiddenFromAi: createHiddenFromAi(auth.organization.localOrganizationId),
    findFreshStringContext: createFreshStringContextLookup(auth),
    repeatedCalls: createRepeatedCalls(auth),
  };
  registerAutomationMcpTools(registry);
  registerBranchMcpTools(registry);
  registerDictionaryMcpTools(registry);
  registerFileMcpTools(registry);
  registerGlossaryMcpTools(registry);
  registerGuidelineMcpTools(registry);
  registerIssueBoardMcpTools(registry);
  registerProjectMcpTools(registry);
  registerQaMcpTools(registry);
  registerStringMcpTools(registry);
  registerTranslationMemoryMcpTools(registry);
  registerVisualContextMcpTools(registry);
}
