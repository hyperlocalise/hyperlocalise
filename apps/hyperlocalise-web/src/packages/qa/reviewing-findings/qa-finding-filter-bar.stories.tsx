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
import { fn } from "storybook/test";

import { DEFAULT_QA_STATUS_FILTER, QA_FILTER_ALL } from "./qa-filters-store";
import { QaFindingFilterBar } from "./qa-finding-filter-bar";
import { QaSearchStore } from "./qa-search-store";

const meta = {
  title: "Packages/QA/Reviewing findings/QA Finding Filter Bar",
  component: QaFindingFilterBar,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    values: {
      locale: QA_FILTER_ALL,
      checkType: QA_FILTER_ALL,
      severity: QA_FILTER_ALL,
      status: DEFAULT_QA_STATUS_FILTER,
    },
    search: new QaSearchStore(),
    locales: [
      { value: "de-DE", label: "German (Germany)", count: 12 },
      { value: "fr-FR", label: "French (France)", count: 7 },
    ],
    checks: [
      { value: "spelling", label: "Spelling", count: 15 },
      { value: "format", label: "Format, tags & ICU", count: 4 },
    ],
    total: 19,
    onChange: fn(),
    onClear: fn(),
  },
  render: function Render(args) {
    const [search] = useState(() => new QaSearchStore());
    const [values, setValues] = useState(args.values);
    return (
      <QaFindingFilterBar
        {...args}
        search={search}
        values={values}
        onChange={(key, value) => {
          setValues((current) => ({ ...current, [key]: value }));
          args.onChange(key, value);
        }}
        onClear={() => {
          setValues(args.values);
          args.onClear();
        }}
      />
    );
  },
} satisfies Meta<typeof QaFindingFilterBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** All open findings. */
export const Default: Story = {};

/** The filters in use are under the bar. */
export const Filtered: Story = {
  args: {
    values: {
      locale: "de-DE",
      checkType: "spelling",
      severity: "error",
      status: DEFAULT_QA_STATUS_FILTER,
    },
  },
};
