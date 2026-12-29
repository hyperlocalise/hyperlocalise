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
  createChange,
  createReorder,
  definePrimitive,
  type ReorderDraft,
  type ReorderMessage,
} from "@ui-sdk/core";

export type SortableOptions = {
  /** The key of every item, in order. */
  order: string[];
  onOrderChange: (order: string[]) => void;
  /** What a screen reader calls an item. */
  labelOf: (key: string) => string;
  /** What a screen reader hears at each step. */
  messageOf: (message: ReorderMessage) => string;
  /** Items that stay out of it, such as a row that was just removed. */
  isFixed: (key: string) => boolean;
  /** Runs each change to what the list shows, so it can be measured before and after. */
  step: (commit: () => void) => void;
};

/** The place the copy under the pointer covers, among the other rows. */
function indexUnderCopy() {
  const copy = document.querySelector("[data-drag-preview]")?.getBoundingClientRect();
  const slot = document.querySelector<HTMLElement>("[data-sort-key][data-dragging]");
  if (!copy || !slot?.parentElement) return undefined;
  const rows = [...slot.parentElement.children].filter(
    (row): row is HTMLElement => row instanceof HTMLElement && row.dataset.sortKey !== undefined,
  );
  const slotTop = slot.getBoundingClientRect().top;
  const slotIndex = rows.indexOf(slot);
  return rows.filter((row, index) => {
    if (row === slot) return false;
    // From the layout, because a row that is still sliding is not where it will be.
    const middle = slotTop + row.offsetTop - slot.offsetTop + row.offsetHeight / 2;
    return index < slotIndex ? copy.top >= middle : copy.bottom > middle;
  }).length;
}

/** The order of a `SortableList`, and the drag that changes it. */
export const sortable = definePrimitive({
  name: "sortable-list",
  options: {
    order: "list",
    onOrderChange: "callback",
    labelOf: "callback",
    messageOf: "callback",
    isFixed: "callback",
    step: "callback",
  },
  controlled: ["order"],
  state: (options: SortableOptions) => ({
    order: options.order,
    moving: null as ReorderDraft | null,
  }),
  sync: (options) => ({ order: options.order }),
  api: (context) => {
    const change = createChange(context);
    const reorder = createReorder(context, {
      slot: "item",
      key: "order",
      draft: "moving",
      // A copy follows the pointer, so a list that scrolls neither cuts it off nor stays still.
      preview: true,
      set: (order, details) => change("order", order, details),
      disabled: (item) => context.options().isFixed(item.key),
      label: (key) => context.options().labelOf(key),
      message: (message) => context.options().messageOf(message),
      step: (commit) => context.options().step(commit),
    });
    const { moveTo } = reorder;
    // Every step of a drag ends here. By itself a row makes room once the pointer is past its
    // middle, a whole row late. Here it does once the copy covers half of it.
    reorder.moveTo = (index) => moveTo(indexUnderCopy() ?? index);
    return reorder;
  },
  slots: (slot) => ({
    root: slot<object, { order: string[]; draggedKey: string | null }>({
      state: (state, { api }) => ({
        order: api.order(state),
        draggedKey: state.moving?.pointer ? (state.moving.keys[0] ?? null) : null,
      }),
    }),
    item: slot<{ value: string }>({
      props: { value: "string" },
      attrs: (state, { api, key }) => ({
        "data-dragging": api.dragging(state, key) ? "" : undefined,
      }),
      bind: (el, part) => part.api.bind(el, part),
    }),
  }),
});
