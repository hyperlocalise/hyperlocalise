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
// @vitest-environment happy-dom

import type { ReactElement } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { ChatRepository } from "./chat-repository";
import {
  chatRepositorySelectionKey,
  decodeChatRepositorySelection,
  encodeChatRepositorySelection,
  parseChatRepositorySelectionKey,
} from "./chat-repository";
import {
  MAX_SELECTED_CHAT_REPOSITORIES,
  RepositorySelector,
  toggleChatRepositorySelection,
} from "./repository-selector";

function renderWithIntl(ui: ReactElement) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );
}

function createRepository(overrides: Partial<ChatRepository> = {}): ChatRepository {
  const name = overrides.name ?? "web";
  const fullName = overrides.fullName ?? `acme/${name}`;
  const provider = overrides.provider ?? "github";

  return {
    archived: false,
    defaultBranch: "main",
    enabled: true,
    fullName,
    name,
    provider,
    selectionKey: chatRepositorySelectionKey(provider, fullName),
    ...overrides,
  };
}

describe("RepositorySelector", () => {
  it("opens the repository menu and selects a GitLab project", async () => {
    const user = userEvent.setup();
    const onSelectedRepositoryKeysChange = vi.fn();
    const gitlabRepository = createRepository({
      provider: "gitlab",
      name: "docs",
      fullName: "acme/platform/docs",
    });

    renderWithIntl(
      <RepositorySelector
        repositories={[createRepository({ name: "web", fullName: "acme/web" }), gitlabRepository]}
        repositoriesIsError={false}
        repositoriesIsLoading={false}
        selectedRepositoryKeys={[]}
        onSelectedRepositoryKeysChange={onSelectedRepositoryKeysChange}
        triggerStyle="button"
      />,
    );

    await user.click(screen.getByRole("button", { name: /repositories for this conversation/i }));
    await user.click(await screen.findByText("acme/platform/docs"));

    expect(onSelectedRepositoryKeysChange).toHaveBeenCalledWith([gitlabRepository.selectionKey]);
  });

  it("lists a Bitbucket repository next to the others and selects it", async () => {
    const user = userEvent.setup();
    const onSelectedRepositoryKeysChange = vi.fn();
    const bitbucketRepository = createRepository({
      provider: "bitbucket",
      name: "mobile",
      fullName: "acme/mobile",
    });

    renderWithIntl(
      <RepositorySelector
        repositories={[
          createRepository({ name: "web", fullName: "acme/web" }),
          bitbucketRepository,
        ]}
        repositoriesIsError={false}
        repositoriesIsLoading={false}
        selectedRepositoryKeys={[]}
        onSelectedRepositoryKeysChange={onSelectedRepositoryKeysChange}
        triggerStyle="button"
      />,
    );

    await user.click(screen.getByRole("button", { name: /repositories for this conversation/i }));
    await user.click(await screen.findByText("acme/mobile"));

    expect(onSelectedRepositoryKeysChange).toHaveBeenCalledWith([bitbucketRepository.selectionKey]);
  });
});

describe("multi-repository selection", () => {
  it("adds a second repository after the main one", async () => {
    const user = userEvent.setup();
    const onSelectedRepositoryKeysChange = vi.fn();
    const web = createRepository({ name: "web", fullName: "acme/web" });
    const ios = createRepository({ name: "ios", fullName: "acme/ios" });

    renderWithIntl(
      <RepositorySelector
        repositories={[web, ios]}
        repositoriesIsError={false}
        repositoriesIsLoading={false}
        selectedRepositoryKeys={[web.selectionKey]}
        onSelectedRepositoryKeysChange={onSelectedRepositoryKeysChange}
        triggerStyle="button"
      />,
    );

    await user.click(screen.getByRole("button", { name: /repositories/i }));
    await user.click(await screen.findByText("acme/ios"));

    expect(onSelectedRepositoryKeysChange).toHaveBeenCalledWith([
      web.selectionKey,
      ios.selectionKey,
    ]);
  });

  it("offers the project's repositories in one click", async () => {
    const user = userEvent.setup();
    const onSelectedRepositoryKeysChange = vi.fn();
    const web = createRepository({ name: "web", fullName: "acme/web" });
    const ios = createRepository({ name: "ios", fullName: "acme/ios" });
    const docs = createRepository({ name: "docs", fullName: "acme/docs" });

    renderWithIntl(
      <RepositorySelector
        repositories={[web, ios, docs]}
        repositoriesIsError={false}
        repositoriesIsLoading={false}
        selectedRepositoryKeys={[]}
        projectRepositoryKeys={[ios.selectionKey, web.selectionKey, "github:acme/gone"]}
        onSelectedRepositoryKeysChange={onSelectedRepositoryKeysChange}
        triggerStyle="button"
      />,
    );

    await user.click(screen.getByRole("button", { name: /repositories/i }));
    await user.click(await screen.findByText(/use this project's repositories \(2\)/i));

    expect(onSelectedRepositoryKeysChange).toHaveBeenCalledWith([
      ios.selectionKey,
      web.selectionKey,
    ]);
  });

  it("keeps pick order, removes on second toggle and stops at the limit", () => {
    expect(toggleChatRepositorySelection(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleChatRepositorySelection(["a", "b"], "a")).toEqual(["b"]);
    const full = Array.from({ length: MAX_SELECTED_CHAT_REPOSITORIES }, (_, index) => `k${index}`);
    expect(toggleChatRepositorySelection(full, "extra")).toEqual(full);
  });

  it("round-trips a selection through the composer draft", () => {
    const keys = ["github:acme/web", "gitlab:acme/platform/docs"];
    expect(decodeChatRepositorySelection(encodeChatRepositorySelection(keys))).toEqual(keys);
    expect(decodeChatRepositorySelection("github:acme/web")).toEqual(["github:acme/web"]);
    expect(decodeChatRepositorySelection(undefined)).toEqual([]);
  });
});

describe("parseChatRepositorySelectionKey", () => {
  it("reads a Bitbucket selection key back", () => {
    expect(parseChatRepositorySelectionKey("bitbucket:acme/web")).toEqual({
      provider: "bitbucket",
      fullName: "acme/web",
    });
    expect(parseChatRepositorySelectionKey("bitbucket:")).toBeNull();
  });
});
