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
import { useState } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";

import { ConnectionField } from "./connection-field";
import type { ContentItem, LoadedContent } from "./content-item";
import { ContentPicker } from "./content-picker";
import { CustomerIoActions, CustomerIoContent, type CustomerIoAction } from "./customer-io-content";
import {
  ExistingTranslationsField,
  type ExistingTranslationPolicy,
} from "./existing-translations-field";
import { HubspotContent } from "./hubspot-content";
import { LanguageMatches } from "./language-matches";
import { MailchimpContent } from "./mailchimp-content";
import { SourceLanguageField } from "./source-language-field";

const EMAILS: ContentItem[] = [
  { id: "email-1", name: "Welcome" },
  { id: "email-2", name: "Your order has shipped" },
  { id: "email-3", name: "We miss you" },
];

const ACTIONS: LoadedContent<CustomerIoAction[]> = {
  status: "ready",
  content: [
    { id: "96", name: "Opening", type: "email", language: "" },
    { id: "97", name: "Nudge", type: "push", language: "" },
    { id: "98", name: "Opening", type: "email", language: "fr" },
  ],
};

function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
}

const meta = {
  title: "Packages/Automations/Choosing content",
  decorators: [
    (Story) => (
      <main className="max-w-xl p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function FieldsStory() {
  const [connection, setConnection] = useState("");
  const [locale, setLocale] = useState("en");
  const [emails, setEmails] = useState(["email-1", "deleted-email"]);
  const [policy, setPolicy] = useState<ExistingTranslationPolicy>("seed_empty");
  return (
    <Rows spacing="2u">
      <ConnectionField
        value={connection}
        connections={[
          { id: "main", displayName: "Acme store" },
          { id: "blog", displayName: "Acme blog" },
        ]}
        placeholder="Select a connection"
        emptyHint="Connect a site first."
        onChange={setConnection}
      />
      <SourceLanguageField value={locale} locales={["en", "fr", "ja"]} onChange={setLocale} />
      <ContentPicker
        label="Emails"
        hint="Leave empty to import every email."
        loading={false}
        items={EMAILS}
        selectedIds={emails}
        emptyLabel="All emails"
        onChange={setEmails}
      />
      <ExistingTranslationsField
        hint="What happens to translations that are already there."
        value={policy}
        onChange={setPolicy}
      />
    </Rows>
  );
}

export const Fields: Story = {
  render: () => <FieldsStory />,
  play: async ({ canvas }) => {
    const emails = canvas.getByRole("button", { name: /^Emails:/ });
    await expect(emails).toHaveTextContent("Welcome, deleted-email");
    await userEvent.click(emails);
    await userEvent.click(await screen.findByRole("option", { name: "We miss you" }));
    await waitFor(() => expect(emails).toHaveTextContent("Welcome, We miss you, deleted-email"));
    await userEvent.keyboard("{Escape}");
  },
};

/** Which language of the service each language goes to. A skipped one says why, in amber. */
export const Languages: Story = {
  render: () => (
    <LanguageMatches
      matches={[
        { locale: "fr-FR", match: "French" },
        { locale: "de-DE", match: "German", problem: "Not on Page" },
        { locale: "ja-JP", problem: "Not in Webflow, skipped" },
      ]}
    />
  ),
};

/** Nothing connected, no language to choose yet, and a list that is still loading or failed. */
export const NothingToChoose: Story = {
  render: () => (
    <Rows spacing="2u">
      <ConnectionField
        value=""
        connections={[]}
        placeholder="Select a connection"
        emptyHint="Connect a site first."
        error="Choose a connection."
        onChange={() => {}}
      />
      <SourceLanguageField
        value=""
        locales={[]}
        unavailable="Choose a project first."
        onChange={() => {}}
      />
      <ContentPicker
        label="Emails"
        hint="Leave empty to import every email."
        loading
        items={[]}
        selectedIds={[]}
        emptyLabel="All emails"
        onChange={() => {}}
      />
      <ContentPicker
        label="Content blocks"
        hint="Leave empty to import every block."
        loading={false}
        loadError="Couldn't load the content blocks."
        items={[]}
        selectedIds={[]}
        emptyLabel="All content blocks"
        onChange={() => {}}
      />
    </Rows>
  ),
};

function HubspotStory() {
  const [selection, setSelection] = useState({ email: ["email-1"], form: [], blog: [] });
  return (
    <HubspotContent
      connected
      library={{
        status: "ready",
        content: { emails: EMAILS, forms: [{ id: "form-1", name: "Newsletter" }], blogPosts: [] },
      }}
      selection={selection}
      onToggle={(kind, id) =>
        setSelection((current) => ({ ...current, [kind]: toggle(current[kind], id) }))
      }
    />
  );
}

export const Hubspot: Story = {
  render: () => <HubspotStory />,
  play: async ({ canvas }) => {
    const email = canvas.getByRole("checkbox", { name: "Select We miss you" });
    await userEvent.click(email);
    await expect(email).toBeChecked();
  },
};

export const HubspotReconnect: Story = {
  render: () => (
    <HubspotContent
      connected
      mustReconnect
      library={{ status: "failed" }}
      selection={{ email: [], form: [], blog: [] }}
      onToggle={() => {}}
    />
  ),
};

export const Mailchimp: Story = {
  render: () => (
    <MailchimpContent
      connected
      library={{
        status: "ready",
        content: {
          campaigns: EMAILS,
          templates: [],
          unsupportedTemplates: [
            { id: "14", name: "Care guide", reason: "Import the campaign instead." },
          ],
          warnings: ["Care guide is drag-and-drop. Import the campaign instead."],
        },
      }}
      selection={{ campaign: ["email-2"], template: [] }}
      onToggle={() => {}}
    />
  ),
};

export const CustomerIo: Story = {
  render: () => (
    <CustomerIoContent
      connected
      lists={{
        broadcast: { status: "loading" },
        campaign: { status: "ready", content: [{ id: "7", name: "Onboarding" }] },
        newsletter: { status: "failed" },
        transactional: { status: "ready", content: [] },
      }}
      selection={{ broadcast: [], campaign: ["7"], newsletter: [], transactional: [] }}
      actionSelection={{
        broadcast: {},
        campaign: { "7": ["96"] },
        newsletter: {},
        transactional: {},
      }}
      onToggle={() => {}}
      onToggleAction={() => {}}
      renderActions={({ kind: _kind, itemId: _itemId, ...choice }) => (
        <CustomerIoActions actions={ACTIONS} {...choice} />
      )}
    />
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Expand Campaigns" }));
    await userEvent.click(canvas.getByRole("button", { name: "Expand Onboarding" }));
    await expect(canvas.getByRole("checkbox", { name: "Select Opening" })).toBeChecked();
    await expect(canvas.getByRole("checkbox", { name: "Select Nudge" })).not.toBeChecked();
    await userEvent.click(canvas.getByRole("button", { name: "Expand Newsletters" }));
    await waitFor(() => expect(canvas.getByText("Couldn't load newsletters.")).toBeVisible());
  },
};
