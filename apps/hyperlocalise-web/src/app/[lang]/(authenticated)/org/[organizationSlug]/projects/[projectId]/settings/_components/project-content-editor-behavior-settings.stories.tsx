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
import { http, HttpResponse, delay } from "msw";
import { IntlProvider } from "react-intl";
import { expect, screen } from "storybook/test";

import type { ProjectDeliveryRequirement } from "@/lib/go-svc/go-svc-client.types";

import { deliveryNeedsMessages } from "@/packages/projects/setting-editor-behavior/delivery-needs.messages";
import { ProjectContentEditorBehaviorSettings } from "./project-content-editor-behavior-settings";
import { projectContentEditorBehaviorMessages as messages } from "@/packages/projects/setting-editor-behavior/editor-behavior-settings.messages";

const PATH = "*/v1/orgs/acme/projects/project_1/content-editor-behavior";

function handlers(deliveryRequirement: ProjectDeliveryRequirement) {
  let behavior = {
    automaticallyGroupIdenticalStrings: false,
    groupingRevision: 0,
    approvedTranslationsOnSourceChange: "stay_approved",
    deliveryRequirement,
    sourceTextEditable: false,
    sourceReviewRequired: true,
    canManage: true,
  };
  return [
    http.get(PATH, () => HttpResponse.json({ contentEditorBehavior: behavior })),
    http.patch(PATH, async ({ request }) => {
      behavior = { ...behavior, ...((await request.json()) as object) };
      return HttpResponse.json({ contentEditorBehavior: behavior });
    }),
  ];
}

/** German for the delivery setting: its longest labels, with compounds that cannot wrap. */
const GERMAN = {
  [messages.deliveryLabel.id]: "Übersetzungen ausliefern",
  [messages.deliveryDescription.id]:
    "Was eine Übersetzung benötigt, bevor Downloads, Synchronisierungen und Veröffentlichungen sie senden. Jede prüfende Person schließt dafür eine Korrekturleseaufgabe ab.",
  [messages.deliveryAny.id]: "Jederzeit",
  [messages.deliveryApproved.id]: "Sobald freigegeben",
  [messages.deliveryOneReview.id]: "Nach einer Korrekturlesung",
  [messages.deliveryTwoReviews.id]: "Nach zwei Korrekturlesungen",
  [deliveryNeedsMessages.nothing.id]: "Keine zusätzlichen Prüfungen",
  [deliveryNeedsMessages.approved.id]: "Freigegeben",
  [deliveryNeedsMessages.reviewers.id]:
    "{count, plural, one {# prüfende Person} other {# prüfende Personen}}",
};

const meta = {
  title: "App/Project settings/Translation and editor behavior",
  component: ProjectContentEditorBehaviorSettings,
  parameters: { layout: "fullscreen", msw: { handlers: handlers("two_reviews") } },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-4xl bg-background p-4">
        <Story />
      </div>
    ),
  ],
  args: { organizationSlug: "acme", projectId: "project_1", canManage: true },
} satisfies Meta<typeof ProjectContentEditorBehaviorSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Each choice shows what it asks for. */
export const DeliveryChoices: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("combobox", { name: "Deliver translations" }));
    await expect(await screen.findByRole("option", { name: /After one review/ })).toHaveTextContent(
      "1 reviewer",
    );
  },
};

/** "Saved" shows beside the name of the setting that changed, and nowhere else. */
export const SettingSaved: Story = {
  parameters: { msw: { handlers: handlers("two_reviews") } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("switch", { name: "Review source text before translation" }),
    );
    const mark = await canvas.findByText("Saved");
    await expect(mark.parentElement).toHaveTextContent(
      "Review source text before translation Saved",
    );
  },
};

/** German labels run about a third longer, and compounds have nowhere to break. */
export const WorstCase: Story = {
  decorators: [
    (Story) => (
      <IntlProvider locale="de" messages={GERMAN} onError={() => undefined}>
        <Story />
      </IntlProvider>
    ),
  ],
  play: async ({ canvas }) => {
    const setting = await canvas.findByRole("combobox", { name: "Übersetzungen ausliefern" });
    const section = setting.closest("section")!;
    await expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth);
  },
};

/** A failed save shows in the setting that people changed. */
export const SaveFailed: Story = {
  parameters: {
    msw: {
      handlers: [
        http.patch(PATH, () => HttpResponse.json({ error: "x" }, { status: 500 })),
        ...handlers("any"),
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("combobox", { name: "Deliver translations" }));
    await userEvent.click(await screen.findByRole("option", { name: /After one review/ }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Couldn't update the Content Editor behavior",
    );
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = {
  parameters: { msw: { handlers: [http.get(PATH, () => delay("infinite"))] } },
};

export const LoadFailed: Story = {
  parameters: {
    msw: { handlers: [http.get(PATH, () => HttpResponse.json({ error: "x" }, { status: 500 }))] },
  },
};
