"use client";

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
import {
  CalendarBlankIcon,
  ChatCircleIcon,
  CircleDashedIcon,
  ImageIcon,
  TagIcon,
  TranslateIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { DateRangeInput, type DateRangeValue } from "@/components/ui/date-input";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";

const meta = {
  title: "UI/ViewToolbar/Filters",
  component: ViewToolbarFilterMenu,
  subcomponents: { ViewToolbarActiveFilters },
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ViewToolbarFilterMenu>;

export default meta;

type Story = StoryObj<typeof FilteredList>;
type Selection = Record<string, string[]>;

const labels = [
  "checkout",
  "legal",
  "marketing",
  "onboarding",
  "billing",
  "release 2.4",
  "Rechtlich zu prüfende Vertragsbedingungen für Bestandskunden",
  "beta",
  "support",
].map((label) => ({ value: label, label }));

function useFields(): ViewToolbarFilterCategory<string>[] {
  const [match, setMatch] = useState("any");
  const [dates, setDates] = useState<DateRangeValue>({ from: "", to: "" });
  return [
    {
      id: "status",
      label: "Status",
      icon: <CircleDashedIcon className="size-4" aria-hidden />,
      choice: "one",
      options: [
        { value: "untranslated", label: "Untranslated" },
        { value: "needs_review", label: "Needs review" },
        { value: "approved", label: "Approved" },
      ],
    },
    {
      id: "qa",
      label: "QA issues",
      icon: <WarningCircleIcon className="size-4" aria-hidden />,
      options: [
        { value: "placeholder", label: "Missing placeholder" },
        { value: "length", label: "Too long" },
        { value: "glossary", label: "Glossary term not used" },
      ],
    },
    {
      id: "labels",
      label: "Labels",
      icon: <TagIcon className="size-4" aria-hidden />,
      operator: {
        value: match,
        options: [
          { value: "any", label: "any of" },
          { value: "all", label: "all of" },
          { value: "none", label: "none of" },
        ],
        onChange: setMatch,
      },
      options: labels,
    },
    {
      id: "comments",
      label: "Comments",
      icon: <ChatCircleIcon className="size-4" aria-hidden />,
      choice: "one",
      options: [
        { value: "with", label: "With comments" },
        { value: "without", label: "Without comments" },
      ],
    },
    {
      id: "added",
      label: "Added",
      icon: <CalendarBlankIcon className="size-4" aria-hidden />,
      choice: "one",
      secondary: true,
      options: [
        { value: "today", label: "Today" },
        { value: "7d", label: "Last 7 days" },
        { value: "30d", label: "Last 30 days" },
      ],
      footer: (
        <DateRangeInput
          value={dates}
          onValueChange={setDates}
          labels="visible"
          fromLabel="From"
          toLabel="Until"
        />
      ),
    },
    {
      id: "type",
      label: "String type",
      icon: <TranslateIcon className="size-4" aria-hidden />,
      choice: "one",
      secondary: true,
      options: [
        { value: "plain", label: "Plain text" },
        { value: "plural", label: "Plural" },
      ],
    },
    {
      id: "screenshots",
      label: "Screenshots",
      icon: <ImageIcon className="size-4" aria-hidden />,
      choice: "one",
      secondary: true,
      options: [
        { value: "with", label: "With screenshots" },
        { value: "without", label: "Without screenshots" },
      ],
    },
  ];
}

function FilteredList({ initial = {} }: { initial?: Selection }) {
  const fields = useFields();
  const [selected, setSelected] = useState<Selection>(initial);
  const [match, setMatch] = useState<"all" | "any">("all");
  const toggle = (id: string, value: string) =>
    setSelected((all) => {
      const current = all[id] ?? [];
      const one = fields.find((field) => field.id === id)?.choice === "one";
      const next = current.includes(value)
        ? current.filter((item) => item !== value)
        : one
          ? [value]
          : [...current, value];
      return { ...all, [id]: next };
    });
  const active = fields.flatMap((field) => {
    const values = selected[field.id] ?? [];
    if (values.length === 0) return [];
    const valueLabel = field.options
      .filter((option) => values.includes(option.value))
      .map((option) => option.label)
      .join(", ");
    return [{ id: field.id, field: field.id, fieldLabel: field.label, valueLabel }];
  });

  return (
    <Box minHeight="screen">
      <ViewToolbar>
        <Text size="small">50 strings</Text>
        <ViewToolbarControls>
          <ViewToolbarFilterMenu
            categories={fields}
            selectedValues={selected}
            onToggleValue={toggle}
            activeCount={active.length}
          />
        </ViewToolbarControls>
      </ViewToolbar>
      <ViewToolbarActiveFilters
        filters={active}
        categories={fields}
        selectedValues={selected}
        onToggleValue={toggle}
        onRemove={(id) => setSelected((all) => ({ ...all, [id]: [] }))}
        onClearAll={() => setSelected({})}
        match={{ value: match, onChange: setMatch }}
        trailing={
          <Text size="xsmall" tone="subtle">
            12 of 50 strings
          </Text>
        }
      />
    </Box>
  );
}

const some = { status: ["needs_review"], labels: ["checkout", "legal"] };

/** The fields used every day come first, and the rest are below the line. */
export const Menu: Story = {
  render: () => <FilteredList initial={some} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("button", { name: /^Filter 2/ }));
    const field = await page.findByRole("menuitem", { name: /^Labels/ });
    await userEvent.hover(field);
    await page.findByRole("menuitemcheckbox", { name: "checkout" });
    await userEvent.click(page.getByRole("menuitemcheckbox", { name: "billing" }));
    await expect(field).toHaveTextContent("3");
  },
};

/** The search finds values as well as fields, and Enter takes the first. */
export const SearchValues: Story = {
  render: () => <FilteredList />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("button", { name: "Filter" }));
    const search = await page.findByRole("textbox", { name: "Filter by…" });
    await userEvent.type(search, "app");
    await userEvent.keyboard("{Enter}");
    await waitFor(() =>
      expect(page.getByRole("menuitemradio", { name: /Approved/ })).toHaveAttribute(
        "aria-checked",
        "true",
      ),
    );
  },
};

/** Arrow keys move through the fields, into one, and back out. */
export const Keyboard: Story = {
  render: () => <FilteredList />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const rtl = getComputedStyle(canvasElement).direction === "rtl";
    await userEvent.click(page.getByRole("button", { name: "Filter" }));
    const search = await page.findByRole("textbox", { name: "Filter by…" });
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.keyboard("{ArrowDown}");
    await expect(page.getByRole("menuitem", { name: /^Status/ })).toHaveFocus();
    await userEvent.keyboard(rtl ? "{ArrowLeft}" : "{ArrowRight}");
    await waitFor(() =>
      expect(page.getByRole("menuitemradio", { name: "Untranslated" })).toHaveFocus(),
    );
    await userEvent.keyboard(rtl ? "{ArrowRight}" : "{ArrowLeft}");
    await waitFor(() => expect(page.getByRole("menuitem", { name: /^Status/ })).toHaveFocus());
  },
};

/** A part of a filter opens its own choices, so changing it doesn't mean finding it again. */
export const ChangeActiveFilter: Story = {
  render: () => <FilteredList initial={some} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("button", { name: /Change how it matches/ }));
    await userEvent.click(await page.findByRole("menuitemradio", { name: "none of" }));
    await expect(
      page.getByRole("button", { name: "Labels: none of. Change how it matches", hidden: true }),
    ).toBeInTheDocument();
  },
};

/** With two filters or more, an item can match all of them or any of them. */
export const MatchAnyFilter: Story = {
  render: () => <FilteredList initial={some} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("button", { name: "Match all filters. Change" }));
    await userEvent.click(await page.findByRole("menuitemradio", { name: "Match any filter" }));
    await expect(
      await page.findByRole("button", { name: "Match any filter. Change" }),
    ).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Remove Status filter" }));
    await expect(page.queryByRole("button", { name: /^Match/ })).not.toBeInTheDocument();
  },
};

/** Another filter, from the end of the row. */
export const AddFilter: Story = {
  render: () => <FilteredList initial={some} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("button", { name: "Filter" }));
    await userEvent.click(await page.findByRole("menuitem", { name: /^Added/ }));
    await page.findByRole("menuitemradio", { name: "Last 7 days" });
  },
};

export const LongValues: Story = {
  render: () => (
    <FilteredList
      initial={{
        status: ["needs_review"],
        qa: ["placeholder", "length", "glossary"],
        labels: labels.map((label) => label.value),
        comments: ["with"],
        added: ["30d"],
        type: ["plural"],
        screenshots: ["without"],
      }}
    />
  ),
};
