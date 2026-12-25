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
import { SelectionResultNotice } from "@/components/ui/selection-result";
import { FailureNotice } from "@/components/ui/failure-notice";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import {
  createEvent,
  expect,
  fireEvent,
  fn,
  screen,
  userEvent,
  waitFor,
  within,
} from "storybook/test";

import type {
  ScreenshotDetail,
  ProjectScreenshotBinding,
  ProjectScreenshotMarker,
} from "@/packages/screenshots/describing-screenshots/screenshot";

import {
  ScreenshotEditor,
  SCREENSHOT_STRING_DRAG_TYPE,
  type ScreenshotEditorProps,
} from "./screenshot-editor";
import type { ProjectScreenshotKeyOption } from "@/packages/screenshots/matching-strings/match-strings-dialog";
import { projectScreenshotsFixture } from "@/packages/screenshots/managing-screenshots/screenshots.fixture";

const SEARCH_RESULTS: ProjectScreenshotKeyOption[] = [
  { id: "key-title", key: "checkout.title", sourceText: "Checkout" },
  { id: "key-pay", key: "checkout.pay", sourceText: "Pay now" },
  { id: "key-total", key: "checkout.total", sourceText: "Total" },
];

const INITIAL_BINDINGS: ProjectScreenshotBinding[] = [
  {
    id: "binding-title",
    externalStringId: "key-title",
    key: "checkout.title",
    sourceText: "Checkout",
    sourcePath: "locales/en/checkout.json",
    marker: { left: 10, top: 8, width: 30, height: 6 },
    source: "manual",
    missingFromImage: false,
  },
  {
    id: "binding-total",
    externalStringId: "key-total",
    key: "checkout.total",
    sourceText: "Total",
    sourcePath: "locales/en/checkout.json",
    marker: { left: 60, top: 70, width: 15, height: 5 },
    source: "auto",
    missingFromImage: false,
  },
];

function detailWith(bindings: ProjectScreenshotBinding[], canManage = true) {
  const shot = projectScreenshotsFixture[0]!;
  return {
    screenshot: {
      id: shot.id,
      name: shot.name,
      filename: shot.filename,
      imageUrl: shot.imageUrl,
      width: shot.width,
      height: shot.height,
      source: shot.source,
      figmaUrl: shot.figmaUrl,
      createdAt: shot.createdAt,
      updatedAt: shot.updatedAt,
    },
    bindings,
    activeMatchProcess: null,
    canManage,
  } satisfies ScreenshotDetail;
}

type HarnessProps = Pick<
  ScreenshotEditorProps,
  | "onCreateBinding"
  | "onUpdateMarker"
  | "onRemoveBinding"
  | "onAcceptBinding"
  | "onMatchAgain"
  | "onReplaceImage"
  | "onSearchKeys"
  | "failure"
  | "imageNotice"
> & { canManage: boolean; bindings: ProjectScreenshotBinding[] };

/** Applies each change to local state, the way go-svc would, and reports it to the spies. */
function EditModeHarness(props: HarnessProps) {
  const [bindings, setBindings] = useState(props.bindings);
  const [open, setOpen] = useState(true);

  return (
    <ScreenshotEditor
      open={open}
      onOpenChange={setOpen}
      detail={detailWith(bindings, props.canManage)}
      isLoading={false}
      isError={false}
      onSearchKeys={props.onSearchKeys}
      onCreateBinding={(option, marker) => {
        props.onCreateBinding(option, marker);
        setBindings((current) => [
          ...current,
          {
            id: `binding-${option.id}`,
            externalStringId: option.id,
            key: option.key,
            sourceText: option.sourceText,
            sourcePath: null,
            marker,
            source: "manual",
            missingFromImage: false,
          },
        ]);
      }}
      onUpdateMarker={(id, marker: ProjectScreenshotMarker) => {
        props.onUpdateMarker(id, marker);
        setBindings((current) =>
          current.map((item) => (item.id === id ? { ...item, marker, source: "manual" } : item)),
        );
      }}
      onRemoveBinding={(id) => {
        props.onRemoveBinding(id);
        setBindings((current) => current.filter((item) => item.id !== id));
      }}
      onAcceptBinding={(id) => {
        props.onAcceptBinding(id);
        setBindings((current) =>
          current.map((item) => (item.id === id ? { ...item, source: "manual" } : item)),
        );
      }}
      onMatchAgain={props.onMatchAgain}
      isMatching={false}
      onReplaceImage={props.onReplaceImage}
      isReplacing={false}
      failure={props.failure}
      imageNotice={props.imageNotice}
    />
  );
}

const meta = {
  title: "Packages/Screenshots/Marking screenshots/Screenshot Editor",
  component: EditModeHarness,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    canManage: true,
    bindings: INITIAL_BINDINGS,
    onSearchKeys: fn(async () => SEARCH_RESULTS),
    onCreateBinding: fn(),
    onUpdateMarker: fn(),
    onRemoveBinding: fn(),
    onAcceptBinding: fn(),
    onMatchAgain: fn(),
    onReplaceImage: fn(),
  },
} satisfies Meta<typeof EditModeHarness>;

export default meta;
type Story = StoryObj<typeof meta>;

async function editLayer() {
  const layer = await screen.findByTestId("image-lightbox-edit-layer");
  // The layer sizes itself to the image, which loads after the dialog opens.
  await waitFor(() => expect(layer.getBoundingClientRect().width).toBeGreaterThan(100));
  return layer;
}

function clientPoint(layer: HTMLElement, xPercent: number, yPercent: number) {
  const rect = layer.getBoundingClientRect();
  return {
    clientX: rect.left + (rect.width * xPercent) / 100,
    clientY: rect.top + (rect.height * yPercent) / 100,
  };
}

function pointer(xy: { clientX: number; clientY: number }) {
  return { ...xy, pointerId: 1, pointerType: "mouse", button: 0, bubbles: true };
}

export const Tagging: Story = {
  play: async ({ args }) => {
    const body = within(document.body);
    await expect(await body.findByText("1 tagged · 1 to review")).toBeInTheDocument();
    await expect(
      body.getByRole("button", { name: /^Box( \d+)? for checkout\.title$/ }),
    ).toHaveAttribute("data-tone", "manual");
    await expect(
      body.getByRole("button", { name: /^Box( \d+)? for checkout\.total$/ }),
    ).toHaveAttribute("data-tone", "auto");
    await userEvent.click(body.getByRole("button", { name: "Add strings" }));
    await waitFor(() => expect(args.onSearchKeys).toHaveBeenCalled());
  },
};

export const DrawAndBind: Story = {
  play: async ({ args }) => {
    const body = within(document.body);
    const layer = await editLayer();

    await fireEvent.pointerDown(layer, pointer(clientPoint(layer, 20, 30)));
    await fireEvent.pointerMove(layer, pointer(clientPoint(layer, 50, 40)));
    await fireEvent.pointerUp(layer, pointer(clientPoint(layer, 50, 40)));

    await expect(await body.findByTestId("image-lightbox-draft-marker")).toBeInTheDocument();
    await expect(body.getByText("Pick a string for the new box")).toBeInTheDocument();

    const results = await body.findAllByRole("button", { name: "Tag box" });
    await userEvent.click(results[0]!);

    await waitFor(() => expect(args.onCreateBinding).toHaveBeenCalledTimes(1));
    const [option, marker] = (args.onCreateBinding as ReturnType<typeof fn>).mock.calls[0]!;
    await expect(option).toMatchObject({ id: "key-pay", key: "checkout.pay" });
    await expect(marker.left).toBeCloseTo(20, 0);
    await expect(marker.top).toBeCloseTo(30, 0);
    await expect(marker.width).toBeCloseTo(30, 0);
    await expect(marker.height).toBeCloseTo(10, 0);
    await waitFor(async () =>
      expect(
        await body.findByRole("button", { name: /^Box( \d+)? for checkout\.pay$/ }),
      ).toBeVisible(),
    );
    await expect(body.queryByTestId("image-lightbox-draft-marker")).not.toBeInTheDocument();
  },
};

export const EscapeCancelsDraw: Story = {
  play: async ({ args }) => {
    const body = within(document.body);
    const layer = await editLayer();
    await fireEvent.pointerDown(layer, pointer(clientPoint(layer, 10, 50)));
    await fireEvent.pointerMove(layer, pointer(clientPoint(layer, 30, 60)));
    await fireEvent.pointerUp(layer, pointer(clientPoint(layer, 30, 60)));
    await expect(await body.findByTestId("image-lightbox-draft-marker")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");

    await waitFor(() =>
      expect(body.queryByTestId("image-lightbox-draft-marker")).not.toBeInTheDocument(),
    );
    // The viewer stays open: Escape only cancelled the box.
    await expect(body.getByTestId("image-lightbox-edit-layer")).toBeInTheDocument();
    await expect(args.onCreateBinding).not.toHaveBeenCalled();
  },
};

export const DragAndBind: Story = {
  play: async ({ args }) => {
    const body = within(document.body);
    const layer = await editLayer();
    await userEvent.click(body.getByRole("button", { name: "Add strings" }));
    const row = await waitFor(() => {
      const element = document.querySelector<HTMLElement>('[data-string-id="key-pay"]');
      if (!element) throw new Error("search result not rendered yet");
      return element;
    });
    await expect(row).toHaveAttribute("draggable", "true");

    // A synthetic DragEvent cannot carry a writable DataTransfer, so the drag data travels
    // through plain functions set on the event.
    const dragged = new Map<string, string>();
    const dragStart = createEvent.dragStart(row);
    Object.defineProperty(dragStart, "dataTransfer", {
      value: {
        setData: (type: string, value: string) => dragged.set(type, value),
        effectAllowed: "all",
      },
    });
    await fireEvent(row, dragStart);
    await expect([...dragged.keys()]).toEqual([SCREENSHOT_STRING_DRAG_TYPE]);
    const dropData = {
      types: [...dragged.keys()],
      getData: (type: string) => dragged.get(type) ?? "",
    };
    const point = clientPoint(layer, 50, 50);
    for (const create of [createEvent.dragOver, createEvent.drop]) {
      const event = create(layer, point);
      Object.defineProperty(event, "dataTransfer", { value: { ...dropData, dropEffect: "none" } });
      await fireEvent(layer, event);
    }

    await waitFor(() => expect(args.onCreateBinding).toHaveBeenCalledTimes(1));
    const [option, marker] = (args.onCreateBinding as ReturnType<typeof fn>).mock.calls[0]!;
    await expect(option).toMatchObject({ id: "key-pay", sourceText: "Pay now" });
    // Centred on the drop point and sized to one line of "Pay now" on an 800px image.
    await expect(marker.left + marker.width / 2).toBeCloseTo(50, 0);
    await expect(marker.top + marker.height / 2).toBeCloseTo(50, 0);
    await expect(marker.width).toBeCloseTo(7, 0);
    await waitFor(async () =>
      expect(
        await body.findByRole("button", { name: /^Box( \d+)? for checkout\.pay$/ }),
      ).toBeVisible(),
    );
  },
};

export const MoveSelectAndRemove: Story = {
  play: async ({ args }) => {
    const body = within(document.body);
    await editLayer();
    await userEvent.click(await body.findByRole("button", { name: "Tagged 1" }));
    await userEvent.click(await body.findByRole("button", { name: /checkout\.title Manual$/ }));
    const marker = await body.findByRole("button", { name: /^Box( \d+)? for checkout\.title$/ });
    await expect(marker).toHaveAttribute("aria-pressed", "true");

    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() =>
      expect(args.onUpdateMarker).toHaveBeenCalledWith("binding-title", {
        left: 10.5,
        top: 8,
        width: 30,
        height: 6,
      }),
    );

    await userEvent.keyboard("{Delete}");
    await waitFor(() => expect(args.onRemoveBinding).toHaveBeenCalledWith("binding-title"));
    await waitFor(() =>
      expect(
        body.queryByRole("button", { name: /^Box( \d+)? for checkout\.title$/ }),
      ).not.toBeInTheDocument(),
    );

    await userEvent.click(await body.findByRole("button", { name: "To review 1" }));
    await userEvent.click(
      await body.findByRole("button", { name: "Reject the match for checkout.total" }),
    );
    await waitFor(() => expect(args.onRemoveBinding).toHaveBeenCalledWith("binding-total"));
    await userEvent.click(await body.findByRole("button", { name: "Tagged 0" }));
    await waitFor(async () =>
      expect(await body.findByText("No strings are tagged on this screenshot yet.")).toBeVisible(),
    );
  },
};

export const AcceptAutomaticMatch: Story = {
  play: async ({ args }) => {
    const body = within(document.body);
    await userEvent.click(
      await body.findByRole("button", { name: "Accept the match for checkout.total" }),
    );
    await expect(args.onAcceptBinding).toHaveBeenCalledWith("binding-total");
    await waitFor(() =>
      expect(
        body.getByRole("button", { name: /^Box( \d+)? for checkout\.total$/ }),
      ).toHaveAttribute("data-tone", "manual"),
    );
    await expect(body.getByText("2 tagged · 0 to review")).toBeInTheDocument();
  },
};

export const MissingAfterReplace: Story = {
  args: {
    bindings: [{ ...INITIAL_BINDINGS[0]!, missingFromImage: true }],
  },
  play: async () => {
    const body = within(document.body);
    const badge = await body.findByText("Not found on new image");
    await waitFor(() => expect(badge).toBeVisible());
    await expect(
      body.getByRole("button", { name: /^Box( \d+)? for checkout\.title$/ }),
    ).toHaveAttribute("data-tone", "missing");
  },
};

export const ReadOnly: Story = {
  args: { canManage: false },
  play: async ({ args }) => {
    const body = within(document.body);
    const hint = await body.findByText(
      "You can view the tags on this screenshot but not change them.",
    );
    await waitFor(() => expect(hint).toBeVisible());
    await expect(body.queryByRole("button", { name: "Replace image" })).not.toBeInTheDocument();
    await expect(
      body.queryByRole("button", { name: "Accept the match for checkout.total" }),
    ).not.toBeInTheDocument();
    const layer = await editLayer();
    await fireEvent.pointerDown(layer, pointer(clientPoint(layer, 20, 30)));
    await fireEvent.pointerUp(layer, pointer(clientPoint(layer, 60, 50)));
    await expect(body.queryByTestId("image-lightbox-draft-marker")).not.toBeInTheDocument();
    await expect(args.onCreateBinding).not.toHaveBeenCalled();
  },
};

export const RepairUnplacedBinding: Story = {
  args: { bindings: [{ ...INITIAL_BINDINGS[0]!, marker: null, missingFromImage: true }] },
  play: async ({ args }) => {
    const layer = await editLayer();
    await fireEvent.pointerDown(layer, pointer(clientPoint(layer, 15, 25)));
    await fireEvent.pointerMove(layer, pointer(clientPoint(layer, 45, 35)));
    await fireEvent.pointerUp(layer, pointer(clientPoint(layer, 45, 35)));

    const button = await screen.findByRole("button", { name: "Repair box" });
    await userEvent.click(button);

    await expect(args.onUpdateMarker).toHaveBeenCalledWith(
      "binding-title",
      expect.objectContaining({ left: expect.closeTo(15, 1) }),
    );
    await expect(args.onCreateBinding).not.toHaveBeenCalled();
  },
};

export const ConfirmReplacement: Story = {
  play: async ({ args }) => {
    const file = new File(["example"], "new-checkout.png", { type: "image/png" });
    const input = await screen.findByTestId("replace-image-input");
    await userEvent.upload(input, file);

    const dialog = await screen.findByRole("alertdialog", { name: "Replace image?" });
    await waitFor(() => expect(within(dialog).getByText(file.name)).toBeVisible());
    await expect(args.onReplaceImage).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Replace image" }));
    await expect(args.onReplaceImage).toHaveBeenCalledWith(file);
  },
};

export const NotSaved: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't save the box"
        reason="Someone else removed this tag. Reload the page to see the current tags."
        onDismiss={fn()}
      />
    ),
  },
  play: async () => {
    await expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save the box");
  },
};

/** After a new image, the side panel says which tags did not find their place. */
export const TagsNotFound: Story = {
  args: {
    imageNotice: (
      <SelectionResultNotice
        result={{ reasons: ["2 tags weren't found on the new image."] }}
        onDismiss={fn()}
      />
    ),
  },
  play: async () => {
    await expect(
      await screen.findByText("2 tags weren't found on the new image."),
    ).toBeInTheDocument();
  },
};
