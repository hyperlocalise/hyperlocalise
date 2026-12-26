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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createBrazeAutomationRecord } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-editor.fixture";

import { ContentEditorBrazePushButton } from "./content-editor-braze-push-button";
import {
  contentEditorBrazePushStoryItems,
  createContentEditorBrazePushMswHandlers,
} from "./content-editor-braze-push-msw-handlers";
import type { ContentEditorBrazePushItem } from "./content-editor-braze-push-queries";

const openItemPath = contentEditorBrazePushStoryItems[0]!.sourcePath;

const meta = {
  title: "CAT/Braze push",
  component: ContentEditorBrazePushButton,
  args: {
    organizationSlug: "story",
    projectId: "story",
    canManageAutomations: true,
    sourcePath: openItemPath,
  },
  parameters: {
    layout: "centered",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/org/story/projects/story/files/content-editor",
      },
    },
  },
} satisfies Meta<typeof ContentEditorBrazePushButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const HiddenWhenFileIsNotBraze: Story = {
  args: {
    sourcePath: "locales/en.json",
  },
  parameters: {
    msw: {
      handlers: createContentEditorBrazePushMswHandlers(),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "Push to Braze" })).toBeNull();
  },
};

export const HiddenWhenNotEligible: Story = {
  parameters: {
    msw: {
      handlers: createContentEditorBrazePushMswHandlers({
        eligibleLocaleCount: 0,
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "Push to Braze" })).toBeNull();
  },
};

export const SingleAutomationEnabled: Story = {
  parameters: {
    msw: {
      handlers: createContentEditorBrazePushMswHandlers(),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Push to Braze" })).toBeEnabled(),
    );
  },
};

export const HiddenWhilePushInProgress: Story = {
  parameters: {
    msw: {
      handlers: createContentEditorBrazePushMswHandlers({
        pushRunInProgress: true,
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "Push to Braze" })).toBeNull();
  },
};

export const DefaultsToOpenTemplate: Story = {
  parameters: {
    msw: {
      handlers: createContentEditorBrazePushMswHandlers(),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pushButton = await canvas.findByRole("button", { name: "Push to Braze" });
    // It stays off until the automation has loaded.
    await waitFor(() => expect(pushButton).toBeEnabled());
    await userEvent.click(pushButton);
    const dialog = await within(document.body).findByRole("dialog", {
      name: "Push to Braze",
    });
    const dialogCanvas = within(dialog);
    await waitFor(() =>
      expect(
        dialogCanvas.getByText(
          "Choose which mapped templates to write as locale-suffixed Braze copies. This does not change the source or publish.",
        ),
      ).toBeVisible(),
    );
    await expect(dialog).toHaveTextContent("Overwrite Braze copies when the remote copy is newer.");
    const openTemplate = await dialogCanvas.findByRole("checkbox", {
      name: /welcome-email/i,
    });
    await expect(openTemplate).toBeChecked();
    await expect(
      await dialogCanvas.findByRole("checkbox", { name: /password-reset/i }),
    ).not.toBeChecked();
    await expect(
      await dialogCanvas.findByRole("checkbox", { name: /hero-promo/i }),
    ).not.toBeChecked();
    await expect(
      await dialogCanvas.findByRole("button", { name: "Push 1 template" }),
    ).toBeEnabled();
  },
};

export const MultipleAutomationsPicker: Story = {
  parameters: {
    msw: {
      handlers: createContentEditorBrazePushMswHandlers({
        extraAutomations: [
          {
            ...createBrazeAutomationRecord(),
            id: "99999999-9999-4999-8999-999999999999",
            name: "EU Braze templates",
            projectId: "story",
          },
        ],
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pushButton = await canvas.findByRole("button", { name: "Push to Braze" });
    // It stays off until the automation has loaded.
    await waitFor(() => expect(pushButton).toBeEnabled());
    await userEvent.click(pushButton);
    const dialog = await within(document.body).findByRole("dialog", {
      name: "Push to Braze",
    });
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: "Automation: Translate Braze email templates" }),
      ).toBeVisible(),
    );
  },
};

const queuedPushBodies: Array<{ inputSnapshot?: Record<string, unknown> }> = [];

export const ConfirmQueuesSelectedTemplates: Story = {
  parameters: {
    msw: {
      handlers: createContentEditorBrazePushMswHandlers({
        onQueue: (body) => {
          queuedPushBodies.push(body);
        },
      }),
    },
  },
  play: async ({ canvasElement }) => {
    queuedPushBodies.length = 0;
    const canvas = within(canvasElement);
    const pushButton = await canvas.findByRole("button", { name: "Push to Braze" });
    // It stays off until the automation has loaded.
    await waitFor(() => expect(pushButton).toBeEnabled());
    await userEvent.click(pushButton);
    const dialog = await within(document.body).findByRole("dialog", {
      name: "Push to Braze",
    });
    const dialogCanvas = within(dialog);
    await dialogCanvas.findByRole("checkbox", { name: /welcome-email/i });
    await userEvent.click(await dialogCanvas.findByRole("checkbox", { name: /hero-promo/i }));
    await userEvent.click(await dialogCanvas.findByRole("button", { name: "Push 2 templates" }));
    await waitFor(() => {
      void expect(queuedPushBodies[0]?.inputSnapshot).toEqual({
        operation: "push_approved",
        sourcePaths: ["braze/templates/welcome-email.html", "braze/content-blocks/hero-promo.html"],
      });
    });
  },
};

async function openDialog(canvasElement: HTMLElement) {
  const pushButton = await within(canvasElement).findByRole("button", { name: "Push to Braze" });
  await waitFor(() => expect(pushButton).toBeEnabled());
  await userEvent.click(pushButton);
  return within(await within(document.body).findByRole("dialog", { name: "Push to Braze" }));
}

/** The dialog stays open with what was chosen, and says that it didn't work. */
export const PushFails: Story = {
  parameters: {
    msw: {
      handlers: createContentEditorBrazePushMswHandlers({
        onQueue: () => new HttpResponse(null, { status: 500 }),
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const dialog = await openDialog(canvasElement);
    await userEvent.click(await dialog.findByRole("button", { name: "Push 1 template" }));
    await waitFor(() => expect(dialog.getByText("Couldn't start the Braze push")).toBeVisible());
    await expect(dialog.getByRole("checkbox", { name: /welcome-email/i })).toBeChecked();
  },
};

export const SelectsAllThatCanBePushed: Story = {
  parameters: { msw: { handlers: createContentEditorBrazePushMswHandlers() } },
  play: async ({ canvasElement }) => {
    const dialog = await openDialog(canvasElement);
    await expect(
      await dialog.findByRole("checkbox", { name: /password-reset.*nothing approved/i }),
    ).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(dialog.getByRole("button", { name: "Select all" }));
    await expect(dialog.getByRole("button", { name: "Push 2 templates" })).toBeEnabled();
    await waitFor(() =>
      expect(dialog.getByText("Pushes approved text in 2 languages")).toBeVisible(),
    );

    await userEvent.click(dialog.getByRole("button", { name: "Clear" }));
    await expect(dialog.getByText("Choose what to push")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Push 0 templates" })).toBeDisabled();

    await userEvent.type(dialog.getByRole("searchbox", { name: "Search templates" }), "hero");
    await waitFor(() => expect(dialog.getAllByRole("listitem")).toHaveLength(1));
  },
};

const manyLocales = (
  "ar bg cs da de el es es-419 et fi fr fr-CA he hi hr hu id it ja ko lt lv ms nb nl pl pt pt-BR ro ru sk sl " +
  "sr-Latn-BA sv th tr uk vi zh-Hans zh-Hant-HK"
).split(" ");

function longItem(input: Partial<ContentEditorBrazePushItem> & { sourcePath: string }) {
  return {
    ...contentEditorBrazePushStoryItems[0]!,
    sourceId: input.sourcePath,
    ...input,
  };
}

export const LongNamesAndManyLocales: Story = {
  parameters: {
    msw: {
      handlers: createContentEditorBrazePushMswHandlers({
        items: [
          longItem({
            sourcePath:
              "braze/templates/lifecycle/2026/datenschutz-grundverordnung-und-benachrichtigungseinstellungen-fuer-geschaeftskunden.html",
            targetLocaleCount: manyLocales.length,
            eligibleLocaleCount: 12,
            eligibleLocales: manyLocales.slice(0, 12),
            locales: manyLocales.map((locale, index) => ({
              locale,
              translationProgress: Math.max(0, 100 - index * 2),
              approvalProgress: index < 12 ? 100 - index * 7 : 0,
            })),
          }),
          longItem({ sourcePath: "braze/templates/q.html" }),
          longItem({
            sourcePath:
              "braze/content-blocks/66f1b2c9a7d04e0012ab34cd/9f8e7d6c5b4a4c3d8e2f1a0b.html",
            status: "push_failed",
            lastError:
              "Braze answered 429 Too Many Requests for content block 9f8e7d6c5b4a4c3d8e2f1a0b. Try again in 12 minutes.",
          }),
          longItem({
            sourcePath: "braze/templates/اتصل-بنا.html",
            eligibleLocaleCount: 0,
            eligibleLocales: [],
            locales: [],
          }),
        ],
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const dialog = await openDialog(canvasElement);
    await userEvent.click(await dialog.findByRole("button", { name: "Show 34 more languages" }));
    await expect(dialog.getByText("zh-Hant-HK")).toBeInTheDocument();
  },
};

export const NothingApprovedYet: Story = {
  parameters: {
    msw: {
      handlers: createContentEditorBrazePushMswHandlers({
        items: contentEditorBrazePushStoryItems.filter((item) => item.eligibleLocaleCount === 0),
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const dialog = await openDialog(canvasElement);
    await waitFor(() =>
      expect(dialog.getByText(/^Only approved translations are pushed/)).toBeVisible(),
    );
  },
};
