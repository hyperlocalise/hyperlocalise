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
import { fn } from "storybook/test";

import {
  customFieldsFixture,
  customFieldValuesFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";
import { DEFAULT_FIELD_TABLE_VIEW } from "@/packages/custom-fields/listing-by-fields/field-table-view";

import { ProjectFieldTable } from "./project-field-table";
import { nativeProjectsFixture, projectLinksFixture } from "./projects.fixture";

const meta = {
  title: "Packages/Projects/Tracking projects/Project Field Table",
  component: ProjectFieldTable,
  tags: ["autodocs"],
  args: {
    projects: nativeProjectsFixture.map((project, index) =>
      index === 0 ? { ...project, customFieldValues: customFieldValuesFixture } : project,
    ),
    fields: {
      fields: customFieldsFixture.filter(({ usedOn }) =>
        (usedOn as readonly string[]).includes("project"),
      ),
      view: DEFAULT_FIELD_TABLE_VIEW,
      onViewChange: fn(),
      onChange: fn(),
    },
    links: projectLinksFixture,
    canEdit: true,
    isLoading: false,
    isNew: () => false,
    onOpenProject: fn(),
  },
} satisfies Meta<typeof ProjectFieldTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ReadOnly: Story = { args: { canEdit: false } };
