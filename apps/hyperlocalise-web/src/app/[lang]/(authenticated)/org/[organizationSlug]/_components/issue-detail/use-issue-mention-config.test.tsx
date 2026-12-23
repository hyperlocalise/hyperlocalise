// @vitest-environment happy-dom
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
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { AppShellSessionProvider } from "@/components/app-shell/store/app-shell-session-context";

import { useIssueMentionConfig } from "./use-issue-mention-config";

const mentions = vi.hoisted(() => vi.fn());
vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { inbox: { mentions } };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

const ada = { userId: "user_1", displayName: "Ada", email: "ada@example.com", avatarUrl: null };

async function names(query: string, canAskAgent: boolean) {
  const { result } = renderHook(
    () =>
      useIssueMentionConfig({
        organizationSlug: "acme",
        projectId: "project_1",
        issueId: "issue_1",
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <IntlProvider locale="en" messages={{}} onError={() => {}}>
          <AppShellSessionProvider
            canAskAgentInQueries={canAskAgent}
            canDeleteQueries={false}
            currentUser={{ name: "Mina", email: "mina@example.com", avatarUrl: null }}
          >
            {children}
          </AppShellSessionProvider>
        </IntlProvider>
      ),
    },
  );
  return (await result.current.search(query)).users.map((user) => user.displayName);
}

describe("useIssueMentionConfig", () => {
  it("lists the agent first, by its name or as an agent, only for people who may ask it", async () => {
    mentions.mockResolvedValue({ mentionSuggestions: { users: [ada], issues: [] } });
    expect(await names("", true)).toEqual(["Hyperlocalise", "Ada"]);
    expect(await names("hyp", true)).toEqual(["Hyperlocalise", "Ada"]);
    expect(await names("Age", true)).toEqual(["Hyperlocalise", "Ada"]);
    expect(await names("ad", true)).toEqual(["Ada"]);
    expect(await names("", false)).toEqual(["Ada"]);
  });

  it("still offers the agent when the people can't be loaded", async () => {
    mentions.mockRejectedValue(new Error("offline"));
    expect(await names("", true)).toEqual(["Hyperlocalise"]);
  });
});
