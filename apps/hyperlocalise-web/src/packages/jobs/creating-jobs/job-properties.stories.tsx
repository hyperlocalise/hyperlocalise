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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, screen } from "storybook/test";

import { Row } from "@/components/ui/layout/row";

import type { JobStringScope } from "./job-plan";
import {
  ReviewerProperty,
  SplitProperty,
  StringScopeProperty,
  TaskTypeProperty,
  type JobKind,
} from "./job-properties";

const reviewers = [
  { id: "mina", name: "Mina Chen", description: "mina@example.com" },
  { id: "otto", name: "Otto Berg", description: "otto@example.com" },
];
const teams = [{ id: "team:nordic", name: "Nordic team", description: "The first to claim it" }];

/** The properties under a new job's text, each keeping its own choice. */
function JobProperties({ disabled = false }: { disabled?: boolean }) {
  const [kind, setKind] = useState<JobKind>("translation");
  const [scope, setScope] = useState<JobStringScope>("all");
  const [split, setSplit] = useState<"files" | "words">("files");
  const [review, setReview] = useState<{ withReviewStep: boolean; reviewerId: string | null }>({
    withReviewStep: true,
    reviewerId: "mina",
  });
  return (
    <Row spacing="1u" wrap="wrap">
      <TaskTypeProperty value={kind} onValueChange={setKind} disabled={disabled} />
      <StringScopeProperty value={scope} onValueChange={setScope} disabled={disabled} />
      <SplitProperty value={split} onValueChange={setSplit} disabled={disabled} />
      <ReviewerProperty
        {...review}
        reviewers={reviewers}
        teams={teams}
        onChange={setReview}
        error={null}
        loading={false}
        disabled={disabled}
      />
    </Row>
  );
}

const meta = {
  title: "Packages/Jobs/Creating jobs/Job Properties",
  component: JobProperties,
  subcomponents: { TaskTypeProperty, StringScopeProperty, SplitProperty, ReviewerProperty },
  tags: ["autodocs"],
  args: { disabled: false },
} satisfies Meta<typeof JobProperties>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What kind of work the job is, which strings it takes, how it is split and who proofreads. */
export const Default: Story = {};

/** While the job is being made. */
export const Disabled: Story = { args: { disabled: true } };

/** Each choice in a menu says what it does. */
export const ChooseATaskType: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Job type:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^Proofread/ }));
    await expect(canvas.getByRole("button", { name: /^Job type:/ })).toHaveTextContent("Proofread");
  },
};
