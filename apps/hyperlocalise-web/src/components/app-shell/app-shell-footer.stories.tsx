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
import type { CSSProperties, ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { createPortal } from "react-dom";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, userEvent, within } from "storybook/test";

import {
  AppShellStoreProvider,
  useAppShellStore,
} from "@/components/app-shell/store/app-shell-store-context";
import {
  APP_SHELL_STORY_ORGANIZATION_SLUG,
  appShellStoryUser,
} from "@/components/app-shell/app-shell.stories.fixture";
import { FileProgressBar } from "@/packages/content-editor/showing-file-progress/file-progress-bar";

import { AppShellFooter } from "./app-shell-footer";

const currentUser = {
  avatarUrl: null,
  email: appShellStoryUser.email,
  name: appShellStoryUser.name,
};

function FooterStoryFrame({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <AppShellStoreProvider defaultNavigationGroups={[]}>
        <div
          className="min-h-screen bg-muted/20 text-foreground"
          style={{ "--app-shell-plan-footer-height": "3rem" } as CSSProperties}
        >
          <div className="mx-auto max-w-5xl px-6 py-10">
            <p className="text-sm text-muted-foreground">
              App shell content placeholder so the fixed footer is shown in context.
            </p>
          </div>
          {children}
        </div>
      </AppShellStoreProvider>
    </QueryClientProvider>
  );
}

/** Stands for the editor, which puts the progress of its file in the footer. */
const EditorFileProgress = observer(function EditorFileProgress() {
  const { footerFileSlot } = useAppShellStore();
  return footerFileSlot
    ? createPortal(
        <FileProgressBar
          locale="vi"
          counts={{
            total: 50,
            untranslated: 10,
            needsReview: 8,
            approved: 32,
            wordsLeft: 148,
            qaIssues: 7,
            openQueries: 3,
          }}
          activeFilter={null}
          canFilterBy={() => true}
          onFilterChange={() => {}}
        />,
        footerFileSlot,
      )
    : null;
});

const meta = {
  title: "App Shell/Footer",
  component: AppShellFooter,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/org/acme/dashboard",
      },
    },
  },
  decorators: [
    (Story) => (
      <FooterStoryFrame>
        <Story />
      </FooterStoryFrame>
    ),
  ],
  args: {
    organizationSlug: APP_SHELL_STORY_ORGANIZATION_SLUG,
    showPlan: false,
  },
} satisfies Meta<typeof AppShellFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

async function expectHelpMenu(canvasElement: HTMLElement) {
  const page = within(canvasElement.ownerDocument.body);
  await userEvent.click(page.getByRole("button", { name: /^Help/ }));
  await expect(await page.findByRole("menuitem", { name: /^What's new/ })).toBeInTheDocument();
  await expect(page.getByRole("menuitem", { name: "Email support" })).toBeInTheDocument();
}

export const HelpOnly: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.queryByRole("button", { name: "New request" })).not.toBeInTheDocument();
    await expectHelpMenu(canvasElement);
  },
};

export const ContentEditor: Story = {
  args: { currentUser, isContentEditor: true },
  render: (args) => (
    <>
      <EditorFileProgress />
      <AppShellFooter {...args} />
    </>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("group", { name: "File progress" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "New request" })).toBeInTheDocument();
  },
};

export const ChatEnabled: Story = {
  args: {
    currentUser,
  },
  play: async ({ canvas }) => {
    const newRequest = canvas.getByRole("button", { name: "New request" });
    await expect(newRequest).toBeInTheDocument();

    await userEvent.click(newRequest);

    await expect(canvas.getByRole("group", { name: "Chat conversations" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /New chat/i })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Help/ })).toBeInTheDocument();
  },
};
