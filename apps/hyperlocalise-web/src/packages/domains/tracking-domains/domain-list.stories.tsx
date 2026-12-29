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
import { expect, fn, screen } from "storybook/test";

import { DomainList } from "./domain-list";
import type { TrackedDomain } from "./tracked-domain";

const domains: TrackedDomain[] = [
  {
    id: "acme",
    domainKey: "acme.com",
    status: "verified",
    locales: [
      { id: "france-fr", label: "French (France)", locale: "fr-FR" },
      { id: "germany-de", label: "German (Germany)", locale: "de-DE" },
    ],
    score: 84,
  },
  {
    id: "docs",
    domainKey: "documentation.international.acme-corporation.example.com",
    status: "pending_verification",
    locales: [],
    score: null,
  },
];

const meta = {
  title: "Packages/Domains/Tracking domains/Domain list",
  component: DomainList,
  tags: ["autodocs"],
  parameters: { pageText: { disable: true } },
  args: {
    domains,
    onAddDomain: fn(),
    onEditLocales: fn(),
    renderLink: ({ domainId, className, children }) => (
      <a href={`#${domainId}`} className={className}>
        {children}
      </a>
    ),
  },
} satisfies Meta<typeof DomainList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Locales can be edited once the domain is verified. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Actions for acme.com" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit languages" }));
    await expect(args.onEditLocales).toHaveBeenCalledWith("acme");
  },
};

/** For people who may not link domains. */
export const ReadOnly: Story = { args: { onAddDomain: undefined, onEditLocales: undefined } };

export const Empty: Story = { args: { domains: [] } };

export const Loading: Story = { args: { domains: null, isLoading: true } };

export const LoadFailed: Story = { args: { domains: null } };
