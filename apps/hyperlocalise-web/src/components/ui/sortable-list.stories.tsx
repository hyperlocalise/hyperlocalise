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
import { expect, fireEvent, screen, userEvent, waitFor, within } from "storybook/test";

import { Badge } from "./badge";
import { useFailureNotice } from "./failure-notice";
import { Input } from "./input";
import { Box } from "./layout/box";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import {
  SortableArrows,
  SortableDetails,
  SortableHandle,
  SortableList,
  SortableSummary,
} from "./sortable-list";
import { Text } from "./typography";

type Item = { id: string; name: string; note?: string; removed?: boolean };

const GLOSSARIES: Item[] = [
  { id: "brand", name: "Brand terms", note: "214 terms" },
  { id: "product", name: "Product names", note: "88 terms" },
  { id: "legal", name: "Legal", note: "51 terms" },
  { id: "support", name: "Support articles", note: "340 terms" },
  { id: "store", name: "App store", note: "19 terms" },
];

type DemoProps = Partial<
  Pick<
    React.ComponentProps<typeof SortableList<Item>>,
    "numbered" | "readOnly" | "disabled" | "isFixed" | "end" | "maxHeight"
  >
> & {
  frame?: "none" | "outline" | "card";
  items?: Item[];
  withField?: boolean;
  /** Puts the old order back after a moment, as a save that didn't work does. */
  saveFails?: boolean;
};

function Demo({
  items = GLOSSARIES,
  frame = "outline",
  withField = false,
  saveFails = false,
  ...props
}: DemoProps) {
  const [shown, setShown] = useState(items);
  const failure = useFailureNotice();
  return (
    <Rows spacing="1u">
      {failure.notice}
      <SortableList
        {...props}
        variant="divided"
        density="compact"
        frame={frame}
        items={shown}
        keyOf={(item) => item.id}
        nameOf={(item) => item.name}
        onReorder={(next) => {
          failure.clear();
          const fixed = shown.flatMap((item, index) =>
            props.isFixed?.(item) ? [[index, item] as const] : [],
          );
          setShown(fixed.reduce((rows, [index, item]) => rows.toSpliced(index, 0, item), next));
          if (saveFails) {
            setTimeout(() => {
              setShown(shown);
              failure.show("Couldn't save the order", new Error("The connection was lost."));
            }, 300);
          }
        }}
      >
        {(item) => (
          <Row spacing="1u" alignY="center">
            <SortableHandle />
            <Box flexSize="grow" minWidth="0">
              <Text size="small" weight="medium" lineClamp={1}>
                {item.name}
              </Text>
            </Box>
            {withField ? (
              <Input aria-label={`Label of ${item.name}`} defaultValue={item.name} />
            ) : null}
            <Badge variant="outline">{item.removed ? "Removed" : item.note}</Badge>
            <SortableArrows />
          </Row>
        )}
      </SortableList>
    </Rows>
  );
}

const meta = {
  title: "UI/SortableList",
  component: Demo,
  subcomponents: {
    SortableList: SortableList as never,
    SortableHandle,
    SortableArrows,
    SortableDetails,
    SortableSummary,
  },
  tags: ["autodocs"],
  args: { frame: "outline", numbered: false, readOnly: false, disabled: false },
  argTypes: {
    frame: { control: "inline-radio", options: ["none", "outline", "card"] },
    items: { control: false },
    isFixed: { control: false },
    end: { control: false },
  },
} satisfies Meta<typeof Demo>;

export default meta;
type Story = StoryObj<typeof meta>;

const names = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .getAllByRole("button", { name: /^Move .* of \d+$/ })
    .map((handle) => handle.getAttribute("aria-label")!.replace(/^Move (.*), .*$/, "$1"));

const handleOf = (canvasElement: HTMLElement, name: string) =>
  within(canvasElement).getByRole("button", { name: new RegExp(`^Move ${name}, `) });

const frames = (count = 2) =>
  new Promise<void>((resolve) => {
    const next = (left: number) =>
      left === 0 ? resolve() : requestAnimationFrame(() => next(left - 1));
    next(count);
  });

/** Presses a handle and moves the pointer over the middle of another row, without letting go. */
async function dragOver(handle: HTMLElement, target: HTMLElement, past = 6) {
  const from = handle.getBoundingClientRect();
  const x = from.left + from.width / 2;
  const y = from.top + from.height / 2;
  const pointer = { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons: 1 };
  await fireEvent.pointerDown(handle, { ...pointer, clientX: x, clientY: y });
  const to = target.getBoundingClientRect();
  const down = to.top > from.top;
  await fireEvent.pointerMove(document, { ...pointer, clientX: x, clientY: y + (down ? 5 : -5) });
  await frames();
  const end = target.getBoundingClientRect();
  const clientY = end.top + end.height / 2 + (down ? past : -past);
  await fireEvent.pointerMove(document, { ...pointer, clientX: x, clientY });
  await frames();
  return {
    drop: async () => {
      await fireEvent.pointerUp(document, { ...pointer, buttons: 0, clientX: x, clientY });
      await frames();
    },
  };
}

/**
 * Six dots at the start of a row to drag it, press it for a menu, or tap it on a phone. The arrows
 * stay in every row. Alt with an arrow key moves the row that has focus.
 */
export const Default: Story = {};

/** Where the order decides something, such as which glossary wins, each row shows its place. */
export const Numbered: Story = { args: { numbered: true } };

/** People who can't change the order see the places, and no buttons. */
export const ReadOnly: Story = {
  args: { numbered: true, readOnly: true },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvas.getByText("5")).toBeInTheDocument();
  },
};

/** While a form is saved. The buttons keep their place and their focus. */
export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement, canvas }) => {
    await userEvent.click(handleOf(canvasElement, "Legal"));
    await expect(screen.queryByRole("menu")).toBeNull();
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    await userEvent.click(canvas.getByRole("button", { name: "Move Legal up" }));
    await expect(names(canvasElement)[2]).toBe("Legal");
  },
};

/** `frame="none"` for a list on a page of its own, `card` on a grey panel. */
export const Frames: Story = {
  render: () => (
    <Rows spacing="3u">
      <Demo frame="none" />
      <Demo frame="outline" />
      <Demo frame="card" />
    </Rows>
  ),
};

/** `isFixed` keeps a row out of it, such as one that was just removed. The others move past it. */
export const FixedRow: Story = {
  args: {
    numbered: true,
    items: GLOSSARIES.map((item) => (item.id === "product" ? { ...item, removed: true } : item)),
    isFixed: (item) => item.removed === true,
  },
  play: async ({ canvasElement, canvas }) => {
    await expect(names(canvasElement)).toEqual([
      "Brand terms",
      "Legal",
      "Support articles",
      "App store",
    ]);
    await userEvent.click(canvas.getByRole("button", { name: "Move Legal up" }));
    await expect(names(canvasElement).slice(0, 2)).toEqual(["Legal", "Brand terms"]);
  },
};

/** One row has no other place to go, so it has no handle and no arrows. */
export const OneRow: Story = {
  args: { items: GLOSSARIES.slice(0, 1) },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** `end` is a row that always stays last, such as what happens when no rule fits. */
export const LastRow: Story = {
  args: {
    numbered: true,
    end: (
      <Text size="small" tone="subtle">
        Everyone else
      </Text>
    ),
  },
};

const STEPS = ["Translate", "Edit", "Proofread", "Sign off"];

/** With `folds`, tall rows hide their `SortableDetails` while one of them is dragged. */
export const TallRows: Story = {
  render: function TallRowsStory() {
    const [steps, setSteps] = useState(STEPS);
    return (
      <SortableList
        folds
        numbered
        spacing="1.5u"
        items={steps}
        keyOf={(step) => step}
        nameOf={(step) => step}
        onReorder={setSteps}
      >
        {(step) => (
          <Box border="standard" borderRadius="medium" background="surface" padding="1.5u">
            <Row spacing="1u" alignY="center">
              <SortableHandle />
              <Box flexSize="grow" minWidth="0">
                <Text size="small" weight="medium">
                  {step}
                  <SortableSummary>
                    <Text tagName="span" size="inherit" tone="subtle" weight="regular">
                      {" · Anyone in the team"}
                    </Text>
                  </SortableSummary>
                </Text>
              </Box>
              <SortableArrows />
            </Row>
            <SortableDetails>
              <Box paddingTop="1.5u">
                <Rows spacing="1u">
                  <Input aria-label={`Who does ${step}`} defaultValue="Anyone in the team" />
                  <Input aria-label={`Hours for ${step}`} defaultValue="24" />
                </Rows>
              </Box>
            </SortableDetails>
          </Box>
        )}
      </SortableList>
    );
  },
  play: async ({ canvasElement, canvas }) => {
    const first = handleOf(canvasElement, "Sign off");
    const before = first.getBoundingClientRect().top;
    const drag = await dragOver(first, handleOf(canvasElement, "Edit").closest("li")!);
    // The fields are gone from the rows while one is dragged.
    await expect(canvas.getByLabelText("Hours for Translate")).not.toBeVisible();
    const copy = document.querySelector<HTMLElement>("[data-drag-preview]")!;
    await expect(copy.getBoundingClientRect().top).toBeLessThan(before);
    await drag.drop();
    await expect(names(canvasElement)).toEqual(["Translate", "Sign off", "Edit", "Proofread"]);
    await expect(canvas.getByLabelText("Hours for Translate")).toBeVisible();
  },
};

/** A drag near the edge of a list with a `maxHeight` scrolls it. */
export const LongList: Story = {
  args: {
    numbered: true,
    maxHeight: "small",
    items: Array.from({ length: 24 }, (_, index) => ({
      id: String(index),
      name: `Glossary ${index + 1}`,
      note: `${(index + 1) * 7} terms`,
    })),
  },
};

export const DragsWithThePointer: Story = {
  tags: ["!autodocs"],
  args: { numbered: true },
  play: async ({ canvasElement }) => {
    const handle = handleOf(canvasElement, "Brand terms");
    const drag = await dragOver(handle, handleOf(canvasElement, "Legal").closest("li")!);
    await expect(document.querySelector("[data-drag-preview]")).not.toBeNull();
    await expect(document.querySelector("[data-dragging]")).toHaveTextContent("Brand terms");
    // The number of the row under the pointer follows.
    await expect(document.querySelector("[data-drag-preview]")).toHaveTextContent(/^3Brand terms/);
    await drag.drop();
    await expect(document.querySelector("[data-drag-preview]")).toBeNull();
    await expect(names(canvasElement)).toEqual([
      "Product names",
      "Legal",
      "Brand terms",
      "Support articles",
      "App store",
    ]);
    // Letting go is not a press, so no menu opens.
    await expect(screen.queryByRole("menu")).toBeNull();
  },
};

export const EscapePutsItBack: Story = {
  tags: ["!autodocs"],
  play: async ({ canvasElement }) => {
    const before = names(canvasElement);
    await dragOver(
      handleOf(canvasElement, "App store"),
      handleOf(canvasElement, "Product names").closest("li")!,
    );
    await expect(names(canvasElement)).not.toEqual(before);
    await userEvent.keyboard("{Escape}");
    await expect(names(canvasElement)).toEqual(before);
    await expect(document.querySelector("[data-drag-preview]")).toBeNull();
  },
};

export const MovesFromTheMenu: Story = {
  tags: ["!autodocs"],
  play: async ({ canvasElement }) => {
    await userEvent.click(handleOf(canvasElement, "Support articles"));
    await userEvent.click(await screen.findByRole("menuitem", { name: /^Move to top/ }));
    await expect(names(canvasElement)[0]).toBe("Support articles");
    await waitFor(() => expect(handleOf(canvasElement, "Support articles")).toHaveFocus());
    await userEvent.keyboard("{Enter}");
    await expect(await screen.findByRole("menuitem", { name: /^Move up/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};

export const MovesWithTheKeyboard: Story = {
  tags: ["!autodocs"],
  args: { withField: true },
  play: async ({ canvasElement, canvas }) => {
    const field = canvas.getByLabelText("Label of Legal");
    await userEvent.click(field);
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    await expect(names(canvasElement)[1]).toBe("Legal");
    await expect(field).toHaveFocus();
    await waitFor(() => expect(document.body).toHaveTextContent("Legal, 2 of 5"));
    await userEvent.keyboard("{Alt>}{Shift>}{ArrowDown}{/Shift}{/Alt}");
    await expect(names(canvasElement)[4]).toBe("Legal");
    await expect(field).toHaveFocus();

    handleOf(canvasElement, "Brand terms").focus();
    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    await expect(names(canvasElement)[1]).toBe("Brand terms");
    await expect(handleOf(canvasElement, "Brand terms")).toHaveFocus();
    await expect(screen.queryByRole("menu")).toBeNull();
  },
};

export const FailedSave: Story = {
  tags: ["!autodocs"],
  args: { saveFails: true },
  play: async ({ canvasElement, canvas }) => {
    const before = names(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Move Brand terms down" }));
    await expect(names(canvasElement)[0]).toBe("Product names");
    await expect(await canvas.findByText(/Couldn't save the order/)).toBeInTheDocument();
    await expect(names(canvasElement)).toEqual(before);
  },
};
