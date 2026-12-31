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
import { NoValue } from "./no-value";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Badge } from "./badge";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { Rows } from "./layout/rows";
import {
  Table,
  TableBody,
  TableCell,
  TableDetailRow,
  TableGroupRow,
  TableHead,
  TableHeader,
  TableLoadingRows,
  TableRow,
  TableRowHeader,
  TableStateRow,
  type TableDensity,
} from "./table";

const meta = {
  title: "UI/Table",
  component: Table,
  subcomponents: {
    TableHeader,
    TableBody,
    TableRow,
    TableHead,
    TableCell,
    TableRowHeader,
    TableDetailRow,
    TableGroupRow,
    TableStateRow,
    TableLoadingRows,
  },
  tags: ["autodocs"],
  args: { density: "default", frame: "outline", layout: "auto", rowHover: true },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof Table>;

export default meta;
type Story = StoryObj<typeof meta>;

const LANGUAGES = [
  { name: "French", code: "fr-FR", strings: 1284, reviewed: 1190, status: "Live" },
  { name: "Japanese", code: "ja-JP", strings: 1284, reviewed: 640, status: "Needs review" },
  { name: "Portuguese (Brazil)", code: "pt-BR", strings: 971, reviewed: 88, status: "Draft" },
  { name: "Vietnamese", code: "vi-VN", strings: 1111, reviewed: 1111, status: "Live" },
];

function LanguageHeader() {
  return (
    <TableHeader background="muted">
      <TableRow>
        <TableHead>Language</TableHead>
        <TableHead>Code</TableHead>
        <TableHead numeric>Strings</TableHead>
        <TableHead numeric>Reviewed</TableHead>
        <TableHead>Status</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function LanguageRows() {
  return LANGUAGES.map((row, index) => (
    <TableRow key={row.code} selected={index === 1}>
      <TableRowHeader>{row.name}</TableRowHeader>
      <TableCell mono tone="subtle">
        {row.code}
      </TableCell>
      <TableCell numeric>{row.strings.toLocaleString("en")}</TableCell>
      <TableCell numeric>{row.reviewed.toLocaleString("en")}</TableCell>
      <TableCell>
        <Badge variant="outline">{row.status}</Badge>
      </TableCell>
    </TableRow>
  ));
}

/** Name it with `aria-label`. Numbers line up with `numeric`, and `TableRowHeader` names a row. */
export const Default: Story = {
  render: (args) => (
    <Table {...args} aria-label="Languages">
      <LanguageHeader />
      <TableBody>
        <LanguageRows />
      </TableBody>
    </Table>
  ),
};

/** `compact` for long tables that people scan, and `comfortable` for a few rows. */
export const Densities: Story = {
  render: () => (
    <Rows spacing="3u">
      {(["compact", "default", "comfortable"] satisfies TableDensity[]).map((density) => (
        <Table key={density} density={density} frame="outline" rowHover aria-label={density}>
          <LanguageHeader />
          <TableBody>
            <LanguageRows />
          </TableBody>
        </Table>
      ))}
    </Rows>
  ),
};

function SortableTable() {
  const [sort, setSort] = useState<{ field: "name" | "strings"; ascending: boolean }>({
    field: "name",
    ascending: true,
  });
  const rows = LANGUAGES.toSorted((a, b) => {
    const order = sort.field === "name" ? a.name.localeCompare(b.name) : a.strings - b.strings;
    return sort.ascending ? order : -order;
  });
  const headProps = (field: "name" | "strings") => ({
    sort:
      sort.field !== field
        ? ("none" as const)
        : sort.ascending
          ? ("ascending" as const)
          : ("descending" as const),
    onSort: () =>
      setSort((current) => ({
        field,
        ascending: current.field === field ? !current.ascending : true,
      })),
  });

  return (
    <Table frame="outline" rowHover aria-label="Languages">
      <TableHeader>
        <TableRow>
          <TableHead {...headProps("name")}>Language</TableHead>
          <TableHead numeric {...headProps("strings")}>
            Strings
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.code}>
            <TableRowHeader>{row.name}</TableRowHeader>
            <TableCell numeric>{row.strings.toLocaleString("en")}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** `sort` and `onSort` on a `TableHead` make its name a button. */
export const Sortable: Story = {
  render: () => <SortableTable />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Strings" });
    const before = button.getBoundingClientRect().width;
    await userEvent.click(button);
    await userEvent.click(button);
    await expect(canvas.getByRole("columnheader", { name: "Strings" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    await expect(canvas.getAllByRole("rowheader")[0]).toHaveTextContent("French");
    // The arrow already had its space, so sorting moves nothing.
    await expect(button.getBoundingClientRect().width).toBe(before);
  },
};

/** `maxHeight` with `stickyHeader` for long tables. `minWidth` lets wide ones scroll sideways. */
export const StickyHeaderAndScrolling: Story = {
  render: () => (
    <div style={{ width: 420 }}>
      <Table
        frame="outline"
        minWidth="large"
        maxHeight="small"
        stickyHeader
        aria-label="Source strings"
      >
        <TableHeader>
          <TableRow>
            <TableHead>Key</TableHead>
            <TableHead>Text</TableHead>
            <TableHead numeric>Length</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {Array.from({ length: 24 }, (_, index) => (
            <TableRow key={index}>
              <TableCell mono>checkout.step_{index + 1}</TableCell>
              <TableCell tone="subtle">Continue to step {index + 1}</TableCell>
              <TableCell numeric>{18 + index}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Scrollable content needs a tab stop, so the keyboard can scroll it.
    const container = await canvas.findByRole("group", { name: "Source strings" });
    await expect(container).toHaveAttribute("tabindex", "0");
    container.scrollTop = 200;
    const header = canvas.getByRole("columnheader", { name: "Key" });
    await expect(
      Math.abs(header.getBoundingClientRect().top - container.getBoundingClientRect().top),
    ).toBeLessThanOrEqual(2);
    container.scrollTop = 0;
  },
};

/** `TableGroupRow` names the rows below it. With `onToggle` it also opens and closes them. */
export const Groups: Story = {
  render: function GroupsStory() {
    const [collapsed, setCollapsed] = useState(false);
    return (
      <Table frame="outline" layout="fixed" aria-label="Changes">
        <TableHeader background="muted">
          <TableRow>
            <TableHead width="third">Key</TableHead>
            <TableHead>Before</TableHead>
            <TableHead>After</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableGroupRow
            colSpan={3}
            count={2}
            collapsed={collapsed}
            onToggle={() => setCollapsed(!collapsed)}
          >
            locales/fr.json
          </TableGroupRow>
          {collapsed
            ? null
            : ["cart.title", "cart.empty"].map((key) => (
                <TableRow key={key} alignY="top">
                  <TableRowHeader mono weight="regular">
                    {key}
                  </TableRowHeader>
                  <TableCell background="critical">Panier</TableCell>
                  <TableCell background="positive">Votre panier</TableCell>
                </TableRow>
              ))}
        </TableBody>
        <TableBody>
          <TableGroupRow colSpan={3} count={1}>
            locales/ja.json
          </TableGroupRow>
          <TableRow>
            <TableRowHeader mono weight="regular">
              cart.title
            </TableRowHeader>
            <TableCell>
              <NoValue />
            </TableCell>
            <TableCell>カート</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    );
  },
};

/** `TableDetailRow` slides open under a row. The row's name is the button that opens it. */
export const DetailRows: Story = {
  render: function Render(args) {
    const [open, setOpen] = useState<string | null>("ja-JP");
    return (
      <Table {...args} aria-label="Languages">
        <LanguageHeader />
        <TableBody>
          {LANGUAGES.flatMap((language) => [
            <TableRow key={language.code}>
              <TableRowHeader>
                <Button
                  variant="link"
                  size="xs"
                  aria-expanded={open === language.code}
                  onClick={() => setOpen(open === language.code ? null : language.code)}
                >
                  {language.name}
                </Button>
              </TableRowHeader>
              <TableCell mono>{language.code}</TableCell>
              <TableCell numeric>{language.strings}</TableCell>
              <TableCell numeric>{language.reviewed}</TableCell>
              <TableCell>{language.status}</TableCell>
            </TableRow>,
            <TableDetailRow
              key={`${language.code}-details`}
              colSpan={5}
              open={open === language.code}
            >
              {`${language.strings - language.reviewed} strings still need review.`}
            </TableDetailRow>,
          ])}
        </TableBody>
      </Table>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("644 strings still need review.")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "French" }));
    await expect(canvas.getByText("94 strings still need review.")).toBeInTheDocument();
  },
};

/** On a phone each row stacks its cells, and every value shows its column's name. */
export const StackedOnPhones: Story = {
  tags: ["!autodocs"],
  globals: { viewport: { value: "mobile1", isRotated: false } },
  render: () => (
    <Table frame="outline" rowHover stackBelow="medium" aria-label="Languages">
      <LanguageHeader />
      <TableBody>
        {LANGUAGES.map((language) => (
          <TableRow key={language.code}>
            <TableRowHeader>{language.name}</TableRowHeader>
            <TableCell label="Code" mono tone="subtle">
              {language.code}
            </TableCell>
            <TableCell label="Strings" numeric>
              {language.strings}
            </TableCell>
            <TableCell label="Approved" numeric>
              {language.reviewed}
            </TableCell>
            <TableCell label="Status">
              <Badge variant="outline">{language.status}</Badge>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  ),
};

/** A table with more columns than fit on any screen keeps the names in view at every width. */
export const FirstColumnStaysAtEveryWidth: Story = {
  render: () => (
    <Table
      frame="card"
      layout="fixed"
      rowHover
      stickyFirstColumn
      stickyOn="all"
      minWidth={{ rem: 110 }}
      aria-label="Languages"
    >
      <LanguageHeader />
      <TableBody>
        {LANGUAGES.map((language, index) => (
          <TableRow key={language.code} selected={index === 1}>
            <TableRowHeader>{language.name}</TableRowHeader>
            <TableCell mono tone="subtle">
              {language.code}
            </TableCell>
            <TableCell numeric>{language.strings}</TableCell>
            <TableCell numeric>{language.reviewed}</TableCell>
            <TableCell>
              <Badge variant="outline">{language.status}</Badge>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  ),
  play: async ({ canvas }) => {
    const container = canvas.getByRole("table", { name: "Languages" }).parentElement!;
    const [first] = canvas.getAllByRole("rowheader");
    const start = first!.getBoundingClientRect().left;
    const end = container.scrollWidth - container.clientWidth;
    container.scrollLeft = getComputedStyle(container).direction === "rtl" ? -end : end;
    await expect(end).toBeGreaterThan(0);
    await expect(Math.abs(first!.getBoundingClientRect().left - start)).toBeLessThanOrEqual(1);
  },
};

/** Numbers keep their columns on a phone. The first column stays while the others slide. */
export const FirstColumnStays: Story = {
  tags: ["!autodocs"],
  globals: { viewport: { value: "mobile1", isRotated: false } },
  render: () => (
    <Table frame="outline" stickyFirstColumn minWidth="large" aria-label="Languages">
      <LanguageHeader />
      <TableBody>
        {LANGUAGES.map((language) => (
          <TableRow key={language.code}>
            <TableRowHeader>{language.name}</TableRowHeader>
            <TableCell mono tone="subtle">
              {language.code}
            </TableCell>
            <TableCell numeric>{language.strings}</TableCell>
            <TableCell numeric>{language.reviewed}</TableCell>
            <TableCell>
              <Badge variant="outline">{language.status}</Badge>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = canvas.getByRole("table", { name: "Languages" });
    const container = table.parentElement;
    if (!container) throw new Error("The table has no container.");
    const [first] = canvas.getAllByRole("rowheader");
    if (!first) throw new Error("The table has no rows.");
    const start = first.getBoundingClientRect().left;
    await waitFor(() => expect(container).toHaveAttribute("data-more-end"));
    const isRtl = getComputedStyle(container).direction === "rtl";
    container.scrollLeft = container.scrollWidth * (isRtl ? -1 : 1);
    await waitFor(() => expect(container).not.toHaveAttribute("data-more-end"));
    await expect(Math.abs(first.getBoundingClientRect().left - start)).toBeLessThan(2);
  },
};

/** With `stackAtStart`, a checkbox stays beside the values of its row. */
export const StackedWithSelection: Story = {
  tags: ["!autodocs"],
  globals: { viewport: { value: "mobile1", isRotated: false } },
  render: () => (
    <Table frame="outline" rowHover stackBelow="medium" aria-label="Languages">
      <TableHeader background="muted">
        <TableRow>
          <TableHead width="icon" hideLabel>
            Select
          </TableHead>
          <TableHead>Language</TableHead>
          <TableHead numeric>Strings</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {LANGUAGES.map((language, index) => (
          <TableRow key={language.code} selected={index === 0}>
            <TableCell stackAtStart>
              <Checkbox defaultChecked={index === 0} aria-label={`Select ${language.name}`} />
            </TableCell>
            <TableRowHeader>{language.name}</TableRowHeader>
            <TableCell label="Strings" numeric>
              {language.strings}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  ),
};

/** `TableLoadingRows` keeps the room for the rows, and `TableStateRow` stands in for them. */
export const LoadingEmptyAndError: Story = {
  render: () => (
    <Rows spacing="3u">
      <Table frame="outline" busy aria-label="Loading">
        <LanguageHeader />
        <TableBody>
          <TableLoadingRows columns={[{}, {}, { numeric: true }, { numeric: true }, {}]} />
        </TableBody>
      </Table>
      <Table frame="outline" aria-label="Empty">
        <LanguageHeader />
        <TableBody>
          <TableStateRow
            colSpan={5}
            align="center"
            title="No languages match"
            description="Try another search, or clear the filters."
            action={
              <Button size="sm" variant="outline">
                Clear filters
              </Button>
            }
          />
        </TableBody>
      </Table>
      <Table frame="outline" aria-label="Error">
        <LanguageHeader />
        <TableBody>
          <TableStateRow
            colSpan={5}
            tone="critical"
            title="Languages did not load"
            description="The server took too long to answer."
            action={
              <Button size="sm" variant="outline">
                Try again
              </Button>
            }
          />
        </TableBody>
      </Table>
    </Rows>
  ),
};
