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

import {
  hyperlabAbControlVariant,
  hyperlabAbExperiment,
  hyperlabAbTreatmentVariant,
  hyperlabCheckoutFlag,
  hyperlabExperimentsFixture,
  hyperlabFlagUsage,
  hyperlabThemeFlag,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import { loaded, renderSentenceLink } from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { AssignmentDialog } from "./assignment-dialog";

const meta = {
  title: "Packages/Hyperlab/Editing flags/AssignmentDialog",
  component: AssignmentDialog,
  tags: ["autodocs"],
  args: {
    flag: hyperlabThemeFlag,
    target: null,
    experiments: loaded(hyperlabExperimentsFixture),
    experimentId: hyperlabAbExperiment.id,
    onExperimentChange: fn(),
    variants: loaded([hyperlabAbControlVariant, hyperlabAbTreatmentVariant]),
    onSave: fn(async () => {}),
    onReload: fn(async () => {}),
    renderIssueLink: renderSentenceLink,
    onClose: fn(),
    onSaved: fn(),
  },
} satisfies Meta<typeof AssignmentDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AddToAVersion: Story = {
  play: async () => {
    await expect(
      await screen.findByRole("dialog", { name: "Add homepage-theme to a variant" }),
    ).toBeInTheDocument();
  },
};

export const EditValue: Story = {
  args: {
    flag: hyperlabCheckoutFlag,
    target: {
      experiment: hyperlabFlagUsage.experiments[0]!,
      variant: hyperlabFlagUsage.experiments[0]!.variants[0]!,
    },
  },
  play: async () => {
    await expect(
      await screen.findByRole("dialog", { name: "Edit new-headline" }),
    ).toBeInTheDocument();
  },
};

export const EveryVersionHasIt: Story = {
  args: { variants: loaded([]) },
  play: async () => {
    await expect(
      await screen.findByText("Every variant of this experiment already has this flag."),
    ).toBeInTheDocument();
  },
};
