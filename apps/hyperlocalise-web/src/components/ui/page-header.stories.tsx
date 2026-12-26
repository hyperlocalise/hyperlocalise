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
import { FlaskIcon } from "@phosphor-icons/react/ssr";
import { InboxIcon } from "@/components/ui/app-icons";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor } from "storybook/test";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

import { PageHeader } from "./page-header";
import { PageShell } from "./page-shell";

const LONG_LOCALIZED_TITLE =
  "Lokalisierungsexperiment für Preisseiten mit Mehrsprachigkeitsunterstützung (Überarbeitung)";

const viewportParameters = {
  viewport: {
    options: {
      narrow: { name: "Narrow", styles: { width: "375px", height: "720px" } },
      wide: { name: "Wide", styles: { width: "1280px", height: "800px" } },
    },
  },
};

const meta = {
  title: "UI/Page Header",
  component: PageHeader,
  parameters: { layout: "padded", ...viewportParameters },
  tags: ["autodocs"],
  args: { title: "Projects", titleVisibility: "visible", statusLabel: "", description: "" },
  argTypes: {
    title: { control: "text" },
    titleVisibility: { control: "inline-radio", options: ["shell", "visible"] },
    description: { control: "text" },
    icon: { control: false },
    back: { control: false },
    badge: { control: false },
    meta: { control: false },
    actions: { control: false },
    children: { control: false },
  },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The name of the page and its main action, which goes last. */
export const Default: Story = {
  args: {
    description: "Everything your team translates.",
    actions: <Button size="sm">Create project</Button>,
  },
};

/** The shell breadcrumb names list pages, so the `h1` is for assistive technology only. */
export const ShellOwnedTitle: Story = {
  render: () => <PageHeader title="Projects" actions={<Button size="sm">Create project</Button>} />,
  play: async ({ canvas }) => {
    const heading = canvas.getByRole("heading", { level: 1, name: "Projects" });
    await expect(heading).toHaveClass("sr-only");
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Create project" })).toBeVisible(),
    );
  },
};

/**
 * Detail pages show the resource name the breadcrumb leaves out. The icon is decorative, and
 * cards below it are `h2` sections, with their visual size set separately from the element.
 */
export const VisibleTitleWithNestedHeadings: Story = {
  globals: { viewport: { value: "wide", isRotated: false } },
  render: () => (
    <PageShell>
      <PageHeader
        titleVisibility="visible"
        icon={FlaskIcon}
        title="Pricing page headline test"
        description="Splits visitors between two headlines on the localized pricing page."
        statusLabel="Running"
        actions={<Button size="sm">Pause experiment</Button>}
      />
      <Card>
        <CardHeader>
          <CardTitle tagName="h2">Details</CardTitle>
          <CardDescription>Name and hypothesis for this experiment.</CardDescription>
        </CardHeader>
        <CardContent>
          <Empty frame="outline">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <InboxIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle tagName="h3" typographyRole="card-title">
                No variants yet
              </EmptyTitle>
              <EmptyDescription>Add a variant to start splitting traffic.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" variant="outline">
                Add variant
              </Button>
            </EmptyContent>
          </Empty>
        </CardContent>
      </Card>
    </PageShell>
  ),
  play: async ({ canvas }) => {
    const pageTitle = canvas.getByRole("heading", {
      level: 1,
      name: "Pricing page headline test",
    });
    await waitFor(() => expect(pageTitle).toBeVisible());
    await expect(pageTitle).toHaveAccessibleName("Pricing page headline test");
    await waitFor(() =>
      expect(canvas.getByRole("heading", { level: 2, name: "Details" })).toBeVisible(),
    );
    const emptyTitle = canvas.getByRole("heading", { level: 3, name: "No variants yet" });
    await expect(emptyTitle).toHaveAttribute("data-typography-role", "card-title");
    await waitFor(() => expect(canvas.getByText("Running")).toBeVisible());
  },
};

/** Long localized titles wrap instead of overflowing; actions drop below on narrow screens. */
export const LongLocalizedTitleNarrow: Story = {
  tags: ["!autodocs"],
  globals: { viewport: { value: "narrow", isRotated: false } },
  render: () => (
    <PageShell>
      <PageHeader
        titleVisibility="visible"
        title={LONG_LOCALIZED_TITLE}
        description="Teilt Besucher zwischen zwei Überschriften auf der lokalisierten Preisseite auf."
        actions={<Button size="sm">Experiment pausieren</Button>}
      />
      <Card size="sm">
        <CardHeader>
          <CardTitle tagName="h2" typographyRole="section-title">
            Zielgruppen und Rollout-Einstellungen für alle Märkte
          </CardTitle>
        </CardHeader>
      </Card>
    </PageShell>
  ),
  play: async ({ canvas, canvasElement }) => {
    const heading = canvas.getByRole("heading", { level: 1, name: LONG_LOCALIZED_TITLE });
    await waitFor(() => expect(heading).toBeVisible());
    await expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth + 1);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

/** A resource's page: the way back, its status beside the name, and its counts under it. */
export const ResourceDetail: Story = {
  render: () => (
    <PageHeader
      titleVisibility="visible"
      back={{ label: "Translation memories", link: <a href="#memories" /> }}
      title="Product UI"
      badge={
        <Badge intent="neutral" appearance="muted">
          Workspace
        </Badge>
      }
      description="Approved translations from the web and mobile apps."
      meta={
        <>
          <span>1,204 entries</span>
          <span aria-hidden>·</span>
          <span>12 languages</span>
        </>
      }
      actions={
        <>
          <Button size="sm" variant="outline">
            Export
          </Button>
          <Button size="sm">Add entry</Button>
        </>
      }
    />
  ),
};
