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
  BookmarkIcon,
  CircleDashedIcon,
  ColumnsIcon,
  FileCodeIcon,
  GlobeIcon,
  KanbanIcon,
  ListBulletsIcon,
  RobotIcon,
  SidebarSimpleIcon,
  TagIcon,
  TranslateIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarDisplayMenu,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
  type ViewToolbarFilterCategory,
  type ViewToolbarViewItem,
} from "@/components/ui/view-toolbar";

const meta = {
  title: "UI/ViewToolbar",
  component: ViewToolbar,
  subcomponents: {
    ViewToolbarViews,
    ViewToolbarControls,
    ViewToolbarFilterMenu,
    ViewToolbarDisplayMenu,
    ViewToolbarActiveFilters,
  },
  tags: ["autodocs"],
  argTypes: { children: { control: false } },
  parameters: {
    layout: "fullscreen",
  },
} satisfies Meta<typeof ViewToolbar>;

export default meta;

type Story = StoryObj<typeof meta>;

function ContentEditorStoryDemo() {
  const [views, setViews] = useState<ViewToolbarViewItem[]>([
    { id: "all", label: "All segments", kind: "system" },
    { id: "untranslated", label: "Untranslated", kind: "system" },
    { id: "needs_review", label: "Needs review", kind: "system" },
    {
      id: "qa_checks",
      label: "QA checks",
      kind: "system",
      icon: <WarningCircleIcon className="size-3.5 text-warning" weight="duotone" aria-hidden />,
    },
    {
      id: "saved-jp-plurals",
      label: "Japanese Plurals & QA",
      kind: "saved",
      icon: <BookmarkIcon className="size-3.5" weight="duotone" aria-hidden />,
    },
  ]);
  const [selectedViewId, setSelectedViewId] = useState("all");
  const [selectedFilters, setSelectedFilters] = useState<Record<string, string[]>>({});
  const [layout, setLayout] = useState<
    "side-by-side" | "grid-context" | "review" | "all-languages"
  >("side-by-side");
  const [groupBy, setGroupBy] = useState<"file" | "status" | "none">("file");
  const [orderBy, setOrderBy] = useState<"file_order" | "untranslated_first" | "qa_first">(
    "file_order",
  );
  const [orderDirection, setOrderDirection] = useState<"asc" | "desc">("asc");
  const [glossaryHighlights, setGlossaryHighlights] = useState(true);
  const [inlinePlurals, setInlinePlurals] = useState(true);
  const [visibleProps, setVisibleProps] = useState<string[]>([
    "key",
    "status",
    "origin",
    "qa",
    "tm_match",
  ]);
  const [railOpen, setRailOpen] = useState(true);

  const categories: ViewToolbarFilterCategory<string>[] = [
    {
      id: "status",
      label: "Status",
      icon: <CircleDashedIcon className="size-3.5" aria-hidden />,
      options: [
        { value: "untranslated", label: "Untranslated" },
        { value: "needs_review", label: "Needs review" },
        { value: "reviewed", label: "Reviewed" },
      ],
    },
    {
      id: "origin",
      label: "Translation origin",
      icon: <TranslateIcon className="size-3.5" aria-hidden />,
      options: [
        { value: "human", label: "Human" },
        {
          value: "ai",
          label: "AI Translator",
          icon: <RobotIcon className="size-3.5 text-primary" weight="duotone" aria-hidden />,
          badge: "Agent",
        },
        { value: "memory", label: "Translation Memory" },
      ],
    },
    {
      id: "file",
      label: "File",
      icon: <FileCodeIcon className="size-3.5" aria-hidden />,
      options: [
        { value: "checkout.json", label: "checkout.json" },
        { value: "billing.json", label: "billing.json" },
      ],
    },
    {
      id: "tags",
      label: "Tags",
      icon: <TagIcon className="size-3.5" aria-hidden />,
      options: [
        { value: "plural", label: "plural" },
        { value: "release-2.4", label: "release-2.4" },
      ],
    },
  ];

  function toggleFilter(field: string, value: string) {
    setSelectedFilters((prev) => {
      const current = prev[field] ?? [];
      const next = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value];
      const copy = { ...prev };
      if (next.length === 0) delete copy[field];
      else copy[field] = next;
      return copy;
    });
  }

  const activeCount = Object.values(selectedFilters).reduce((sum, list) => sum + list.length, 0);
  const activeFilterChips = Object.entries(selectedFilters).map(([field, values]) => ({
    id: field,
    field,
    fieldLabel: categories.find((c) => c.id === field)?.label ?? field,
    valueLabel: values.join(", "),
  }));

  return (
    <div className="min-h-80 bg-background">
      <ViewToolbar>
        <ViewToolbarViews
          views={views}
          selectedViewId={selectedViewId}
          onSelectView={setSelectedViewId}
          onSaveView={(name) => {
            const id = `saved-${Date.now()}`;
            setViews((prev) => [...prev, { id, label: name, kind: "saved" }]);
            setSelectedViewId(id);
          }}
          onDeleteSavedView={(id) => {
            setViews((prev) => prev.filter((v) => v.id !== id));
            if (selectedViewId === id) setSelectedViewId("all");
          }}
        />
        <ViewToolbarControls>
          <ViewToolbarFilterMenu
            categories={categories}
            selectedValues={selectedFilters}
            onToggleValue={toggleFilter}
            activeCount={activeCount}
            quickFilters={[
              {
                id: "untranslated",
                label: "Untranslated",
                active: (selectedFilters.status ?? []).includes("untranslated"),
                onToggle: () => toggleFilter("status", "untranslated"),
              },
              {
                id: "ai",
                label: "AI Agent",
                active: (selectedFilters.origin ?? []).includes("ai"),
                icon: <UnicornIcon className="size-3" aria-hidden />,
                onToggle: () => toggleFilter("origin", "ai"),
              },
            ]}
          />
          <ViewToolbarDisplayMenu
            layouts={[
              {
                id: "side-by-side",
                label: "Side by side",
                icon: <ColumnsIcon className="size-3.5" weight="duotone" aria-hidden />,
              },
              {
                id: "grid-context",
                label: "Grid + context",
                icon: <ColumnsIcon className="size-3.5" aria-hidden />,
              },
              {
                id: "review",
                label: "Review",
                icon: <ColumnsIcon className="size-3.5" aria-hidden />,
              },
              {
                id: "all-languages",
                label: "All languages",
                icon: <ColumnsIcon className="size-3.5" aria-hidden />,
              },
            ]}
            layout={layout}
            onLayoutChange={setLayout}
            groupOptions={[
              { value: "file", label: "By file" },
              { value: "status", label: "By status" },
              { value: "none", label: "No grouping" },
            ]}
            groupBy={groupBy}
            onGroupByChange={setGroupBy}
            orderOptions={[
              { value: "file_order", label: "File order" },
              { value: "untranslated_first", label: "Untranslated first" },
              { value: "qa_first", label: "QA checks first" },
            ]}
            orderBy={orderBy}
            onOrderByChange={setOrderBy}
            orderDirection={orderDirection}
            onOrderDirectionToggle={() => setOrderDirection((d) => (d === "asc" ? "desc" : "asc"))}
            toggles={[
              {
                id: "glossary",
                label: "Highlight glossary terms",
                checked: glossaryHighlights,
                onCheckedChange: setGlossaryHighlights,
              },
              {
                id: "plurals",
                label: "Inline ICU plural forms",
                checked: inlinePlurals,
                onCheckedChange: setInlinePlurals,
              },
            ]}
            properties={[
              { id: "key", label: "String key", visible: visibleProps.includes("key") },
              { id: "status", label: "Status", visible: visibleProps.includes("status") },
              { id: "origin", label: "Origin", visible: visibleProps.includes("origin") },
              { id: "qa", label: "QA checks", visible: visibleProps.includes("qa") },
              { id: "tm_match", label: "TM match", visible: visibleProps.includes("tm_match") },
            ]}
            onToggleProperty={(propId) =>
              setVisibleProps((prev) =>
                prev.includes(propId) ? prev.filter((p) => p !== propId) : [...prev, propId],
              )
            }
          />
          <Button
            type="button"
            variant="quiet"
            size="icon-compact"
            aria-label="Toggle TM & Glossary panel"
            aria-pressed={railOpen}
            onClick={() => setRailOpen((v) => !v)}
            shape="pill"
          >
            <SidebarSimpleIcon weight={railOpen ? "duotone" : "regular"} aria-hidden />
          </Button>
          <span className="ms-1 hidden items-center gap-1 rounded-full bg-muted/60 px-2.5 py-1 font-mono text-2xs text-muted-foreground sm:inline-flex">
            <GlobeIcon className="size-3.5 text-primary" weight="duotone" aria-hidden />
            ja-JP
          </span>
        </ViewToolbarControls>
      </ViewToolbar>
      <ViewToolbarActiveFilters
        filters={activeFilterChips}
        onRemove={(field) =>
          setSelectedFilters((prev) => {
            const next = { ...prev };
            delete next[field];
            return next;
          })
        }
        onClearAll={() => setSelectedFilters({})}
      />
    </div>
  );
}

/** Views at the start and controls at the end. Most lists need no more. */
export const Default: Story = {
  render: () => {
    const [selectedView, setSelectedView] = useState("all");
    const [layout, setLayout] = useState<"list" | "board">("list");
    return (
      <div className="bg-background">
        <ViewToolbar>
          <ViewToolbarViews
            views={[
              { id: "active", label: "Active", kind: "system" },
              { id: "backlog", label: "Backlog", kind: "system" },
              { id: "all", label: "All jobs", kind: "system" },
              { id: "qa-saved", label: "QA Gate Regressions", kind: "saved" },
            ]}
            selectedViewId={selectedView}
            onSelectView={setSelectedView}
          />
          <ViewToolbarControls>
            <ViewToolbarDisplayMenu
              layouts={[
                {
                  id: "list",
                  label: "List",
                  icon: <ListBulletsIcon className="size-3.5" aria-hidden />,
                },
                {
                  id: "board",
                  label: "Board",
                  icon: <KanbanIcon className="size-3.5" aria-hidden />,
                },
              ]}
              layout={layout}
              onLayoutChange={setLayout}
            />
          </ViewToolbarControls>
        </ViewToolbar>
      </div>
    );
  },
};

/** With filters, saved views and more ways to show the segments. */
export const ContentEditor: Story = {
  render: () => <ContentEditorStoryDemo />,
};

/**
 * People save the filters they use often as a view. **Save view** shows only while there is something
 * to save. A view that was opened and then changed gets a dot, and can be updated from its menu or
 * from Save view. After a few, the rest are in a menu. In a feature, `useSavedViews` in
 * `src/packages/saving-views` gives all these props.
 */
export const SavedViews: Story = {
  render: () => {
    const [selected, setSelected] = useState("mine");
    return (
      <ViewToolbar>
        <ViewToolbarViews
          views={[
            { id: "mine", label: "Mine", kind: "system" },
            { id: "all", label: "All open", kind: "system" },
            { id: "s1", label: "Urgent in Japanese", kind: "saved", changed: selected !== "s1" },
            { id: "s2", label: "Glossary violations", kind: "saved" },
            { id: "s3", label: "Waiting for a client", kind: "saved" },
            { id: "s4", label: "QA failures", kind: "saved" },
            { id: "s5", label: "Checkout", kind: "saved" },
            { id: "s6", label: "Release 2.4", kind: "saved" },
            { id: "s7", label: "Source mistakes", kind: "saved" },
          ]}
          selectedViewId={selected}
          onSelectView={setSelected}
          onSaveView={() => {}}
          onUpdateSavedView={() => {}}
          onRenameSavedView={() => {}}
          onDeleteSavedView={() => {}}
        />
      </ViewToolbar>
    );
  },
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "2 more" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "Release 2.4" }));
    // A view picked from the menu joins the bar, where it has its own menu.
    await expect(
      await canvas.findByRole("button", { name: "Release 2.4", pressed: true }),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Options for Release 2.4" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "Rename" }));
    const field = await canvas.findByRole("textbox", { name: "Rename Release 2.4" });
    // Focus stays in the field after the menu has closed.
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(field).toHaveFocus());
    await userEvent.keyboard("{Escape}");

    await userEvent.click(canvas.getByRole("button", { name: "Save view" }));
    const update = await body.findByRole("button", { name: "Update “Urgent in Japanese”" });
    await waitFor(() => expect(update).toBeVisible());
    await userEvent.type(body.getByLabelText("Or save as a new view"), "checkout");
    await expect(await body.findByRole("button", { name: "Replace" })).toBeEnabled();
  },
};

/** The saved views didn't load. */
export const SavedViewsFailed: Story = {
  render: () => (
    <ViewToolbar>
      <ViewToolbarViews
        views={[{ id: "all", label: "All open", kind: "system" }]}
        selectedViewId="all"
        onSelectView={() => {}}
        onRetrySavedViews={() => {}}
      />
    </ViewToolbar>
  ),
};

/** `variant="page"` lines the controls up with the content of a padded page. */
export const OnAPage: Story = {
  render: () => (
    <Box padding="3u">
      <ViewToolbar variant="page">
        <ViewToolbarViews
          views={[
            { id: "all", label: "All releases", kind: "system" },
            { id: "live", label: "Live", kind: "system" },
          ]}
          selectedViewId="all"
          onSelectView={() => {}}
        />
        <ViewToolbarControls>
          <ViewToolbarFilterMenu
            categories={[
              {
                id: "locale",
                label: "Language",
                options: [{ value: "ja-JP", label: "Japanese" }],
              },
            ]}
            selectedValues={{ locale: ["ja-JP"] }}
            onToggleValue={() => {}}
            activeCount={1}
          />
        </ViewToolbarControls>
      </ViewToolbar>
      <ViewToolbarActiveFilters
        variant="page"
        filters={[
          { id: "locale", field: "locale", fieldLabel: "Language", valueLabel: "Japanese" },
        ]}
        onRemove={() => {}}
        onClearAll={() => {}}
      />
      <Text>Release 2.4 is live in 12 languages.</Text>
    </Box>
  ),
  play: async ({ canvas }) => {
    const content = canvas.getByText("Release 2.4 is live in 12 languages.");
    const start = Math.round(content.getBoundingClientRect().left);
    const view = canvas.getByRole("button", { name: "All releases" });
    await expect(Math.round(view.getBoundingClientRect().left)).toBe(start);
    const bar = canvas.getByRole("banner");
    await expect(Math.round(bar.getBoundingClientRect().left)).toBe(start);
    await expect(getComputedStyle(bar).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  },
};

export const WorstCaseStressTest: Story = {
  tags: ["!autodocs"],
  render: () => {
    const [selectedView, setSelectedView] = useState("saved-long");
    return (
      <div className="min-h-64 bg-background">
        <ViewToolbar>
          <ViewToolbarViews
            views={[
              { id: "all", label: "All segments", kind: "system" },
              { id: "vi", label: "Tiếng Việt có dấu rất dài — kiểm tra hiển thị", kind: "system" },
              {
                id: "saved-long",
                label:
                  "Q4 APAC Enterprise Localization — Japanese, Korean & Traditional Chinese QA Gate Regressions",
                kind: "saved",
              },
              { id: "saved-short", label: "A", kind: "saved" },
            ]}
            selectedViewId={selectedView}
            onSelectView={setSelectedView}
            onSaveView={() => {}}
            onDeleteSavedView={() => {}}
          />
          <ViewToolbarControls>
            <ViewToolbarFilterMenu
              categories={[
                {
                  id: "translator",
                  label: "Übersetzungsursprung",
                  options: [
                    {
                      value: "long",
                      label: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
                      badge: "Enterprise Agent",
                    },
                  ],
                },
              ]}
              selectedValues={{ translator: ["long"] }}
              onToggleValue={() => {}}
              activeCount={1284}
            />
          </ViewToolbarControls>
        </ViewToolbar>
        <ViewToolbarActiveFilters
          filters={[
            {
              id: "f1",
              field: "translator",
              fieldLabel: "Übersetzungsursprung",
              valueLabel: "Aleksandra Wiśniewska-Kowalczyk, Bartholomew Fitzgerald, Quynh Anh",
            },
          ]}
          onRemove={() => {}}
          onClearAll={() => {}}
        />
      </div>
    );
  },
};
