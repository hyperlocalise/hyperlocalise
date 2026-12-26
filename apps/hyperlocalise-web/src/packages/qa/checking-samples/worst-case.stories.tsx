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

import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";

import {
  ana,
  failedSample,
  finishedStrings,
  germanChoice,
  passedSample,
  sampleReviewers,
  sampleRules,
  unfinishedStrings,
} from "./sample.fixture";
import { SampleCard } from "./sample-card";
import { SampleChecker } from "./sample-checker";
import { SampleStrings } from "./sample-strings";
import {
  arabicName,
  emailName,
  longName,
  manyStrings,
  shortName,
  smallestSample,
  worstSample,
  worstStrings,
} from "./worst-sample.fixture";

const DATA = {
  demo: {
    name: "Demo data",
    samples: [failedSample, passedSample],
    choices: [germanChoice],
    reviewers: sampleReviewers,
    translator: ana,
    checking: unfinishedStrings(5),
    finished: finishedStrings,
    rules: sampleRules,
  },
  worst: {
    name: "Worst case",
    samples: [
      worstSample,
      smallestSample,
      { ...worstSample, id: "worst_3", outcome: "rest" as const },
    ],
    choices: ["pt-BR", "zh-Hant-HK"].map((targetLocale) => ({
      targetLocale,
      riskyStrings: 1,
      sizes: [
        { percent: 5, strings: 1, words: 1 },
        { percent: 10, strings: 5000, words: 1_284_112 },
      ],
    })),
    reviewers: [longName, emailName, shortName, arabicName],
    translator: emailName,
    checking: worstStrings.map((string, index) =>
      index === 0 ? { ...string, checked: false } : string,
    ),
    finished: worstStrings,
    rules: {
      passMark: 99.75,
      dimensionWeights: { accuracy: 1.5 },
      severityPoints: { minor: 0.33 },
    },
  },
  one: {
    name: "One",
    samples: [smallestSample],
    choices: [],
    reviewers: [shortName],
    translator: null,
    checking: [{ ...worstStrings[1]!, checked: false }],
    finished: [worstStrings[1]!],
    rules: { passMark: 100 },
  },
  many: {
    name: "2,000 strings",
    samples: [worstSample],
    choices: [],
    reviewers: [],
    translator: null,
    checking: manyStrings.map((string, index) =>
      index > 1500 ? { ...string, checked: false } : string,
    ),
    finished: manyStrings,
    rules: sampleRules,
  },
};
type DataName = keyof typeof DATA;

/** The three parts with data made to break them. The switch is for this story only. */
function WorstCase({ part }: { part: "card" | "checker" | "strings" }) {
  const [name, setName] = useState<DataName>("worst");
  const data = DATA[name];
  return (
    <Rows spacing="3u">
      <SegmentedControl aria-label="Data" size="compact" value={name} onValueChange={setName}>
        {(Object.keys(DATA) as DataName[]).map((key) => (
          <SegmentedControlItem key={key} value={key}>
            {DATA[key].name}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      <Box key={name}>
        {part === "card" ? (
          <SampleCard
            {...data}
            canManage
            renderLink={() => <a href="#sample" />}
            onStart={async () => {}}
            onAct={async () => {}}
          />
        ) : part === "checker" ? (
          <SampleChecker
            sourceLocale="en-US"
            targetLocale="ar-SA"
            strings={data.checking}
            rules={data.rules}
            onClose={() => {}}
            onChecked={async () => {}}
            onMark={async (id, values) => ({ ...values, id: `${id}-${Date.now()}` })}
            onUnmark={async () => {}}
            onFinish={async () => {}}
          />
        ) : (
          <SampleStrings strings={data.finished} sourceLocale="en-US" targetLocale="ar-SA" />
        )}
      </Box>
    </Rows>
  );
}

const meta = {
  title: "Packages/QA/Checking samples/Worst case",
  component: WorstCase,
  tags: ["!autodocs"],
  parameters: { layout: "padded" },
  args: { part: "card" },
} satisfies Meta<typeof WorstCase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Card: Story = {};
export const Checker: Story = { args: { part: "checker" } };
export const Strings: Story = { args: { part: "strings" } };
