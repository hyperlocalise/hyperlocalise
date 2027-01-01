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
import { IntlProvider } from "react-intl";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { buildPlatformMatrix } from "./build-compare-matrix";
import { buildWorstCaseMatrix, worstCaseMessages } from "./compare-matrix.fixture";
import { CompareScene } from "./compare-scene";
import { MatrixIntro } from "./matrix-intro";

const meta = {
  title: "Marketing/Compare/Scene",
  component: CompareScene,
  parameters: { layout: "fullscreen" },
  args: {
    locale: "en",
    label: "Features",
    intro: <MatrixIntro body="Every row, with its evidence." title="Now look at all of it" />,
    matrix: buildPlatformMatrix("en"),
  },
  decorators: [
    (Story) => (
      <div className="pt-16">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CompareScene>;

export default meta;
type Story = StoryObj<typeof meta>;

const LANDING = { timeout: 8000 };

export const Default: Story = {};

/** A question falls into our column, and its row opens with the evidence. */
export const AskInTheScene: Story = {
  play: async ({ canvas }) => {
    const [box] = canvas.getAllByRole("textbox", { name: "Ask whether we do it" });
    await userEvent.type(box!, "dub our videos and match the lips{Enter}");

    await waitFor(
      () => expect(canvas.getByText("Yes, it does", { selector: "p" })).toBeVisible(),
      LANDING,
    );
    await userEvent.click(canvas.getByRole("button", { name: "See it in the matrix" }));
    await waitFor(
      () =>
        expect(canvas.getByRole("button", { name: /Dub a video.*You asked/ })).toHaveAttribute(
          "aria-expanded",
          "true",
        ),
      LANDING,
    );
  },
};

/** The same in the box above the full table. */
export const AskInTheMatrix: Story = {
  play: async ({ canvas }) => {
    const table = canvas.getByRole("table", { name: "Features" });
    const box = canvas.getAllByRole("textbox", { name: "Ask whether we do it" })[1]!;

    await userEvent.type(box, "make me a sandwich{Enter}");
    await expect(canvas.getByText("We don’t know that one yet")).toBeVisible();

    await userEvent.type(box, "keep our data in Europe{Enter}");
    await waitFor(() => expect(within(table).getByText("You asked")).toBeVisible(), LANDING);
    await expect(canvas.queryByText("We don’t know that one yet")).toBeNull();
  },
};

export const Filters: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Where they are ahead/ }));
    const table = canvas.getByRole("table", { name: "Features" });
    await expect(
      within(table).getByText("Choose the region where your data is kept"),
    ).toBeVisible();
    await expect(within(table).queryByText("Keep working without internet")).toBeNull();
  },
};

/** A topic starts short, with one place where others are ahead, and opens in full. */
export const Topics: Story = {
  play: async ({ canvas }) => {
    const table = canvas.getByRole("table", { name: "Features" });
    await expect(within(table).getByText("Find a text in every project at once")).toBeVisible();
    await expect(within(table).queryByText("Search for a whole word")).toBeNull();

    await userEvent.selectOptions(
      canvas.getByRole("combobox", { name: "Topic" }),
      "Find the right strings",
    );
    await expect(within(table).getByText("Search for a whole word")).toBeVisible();
    await expect(within(table).queryByText("Ship it")).toBeNull();
  },
};

export const ShowMore: Story = {
  play: async ({ canvas }) => {
    const table = canvas.getByRole("table", { name: "Features" });
    const more = within(table).getAllByRole("button", { name: /^Show \d+ more$/ });
    await userEvent.click(more[0]!);
    await expect(within(table).getAllByRole("button", { name: /^Show \d+ more$/ })).toHaveLength(
      more.length - 1,
    );
    await expect(document.activeElement?.closest("[data-row]")).not.toBeNull();
  },
};

/** Long words, long labels, one-word texts, and a quote nobody can break. */
export const WorstCase: Story = {
  args: { matrix: buildWorstCaseMatrix() },
  decorators: [
    (Story) => (
      <IntlProvider locale="de" messages={worstCaseMessages} onError={() => {}}>
        <Story />
      </IntlProvider>
    ),
  ],
};
