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
import type { ReactElement, ReactNode } from "react";

import type { InboxListRow } from "./inbox-list-grouping";

export type InboxListItemSelection =
  | { kind: "conversation"; id: string }
  | { kind: "notification"; id: string };

/** What the link of a row gets. `onNavigate` runs when the link opens its page in this tab. */
export type InboxItemLinkProps = {
  "aria-current": "page" | undefined;
  "data-inbox-row": string;
  "data-unread"?: "true";
  children: ReactNode;
  className: string;
  onNavigate: () => void;
};

export type RenderInboxItemLink = (
  item: InboxListItemSelection,
  props: InboxItemLinkProps,
) => ReactElement;

export type InboxSelection =
  | { kind: "conversation"; id: string }
  | { kind: "notification"; id: string }
  | { kind: "new" }
  | null;

export function resolveInboxSelection(input: {
  composeNew: boolean;
  urlConversationId?: string;
  urlNotificationId?: string;
  firstConversationId?: string;
  firstNotificationId?: string;
}): InboxSelection {
  if (input.composeNew) {
    return { kind: "new" };
  }
  if (input.urlNotificationId) {
    return { kind: "notification", id: input.urlNotificationId };
  }
  if (input.urlConversationId) {
    return { kind: "conversation", id: input.urlConversationId };
  }
  if (input.firstConversationId) {
    return { kind: "conversation", id: input.firstConversationId };
  }
  if (input.firstNotificationId) {
    return { kind: "notification", id: input.firstNotificationId };
  }
  return null;
}

export function inboxSelectionsEqual(left: InboxSelection, right: InboxSelection): boolean {
  if (left === right) {
    return true;
  }
  if (!left || !right) {
    return false;
  }
  if (left.kind === "new" && right.kind === "new") {
    return true;
  }
  if (left.kind === "conversation" && right.kind === "conversation") {
    return left.id === right.id;
  }
  if (left.kind === "notification" && right.kind === "notification") {
    return left.id === right.id;
  }
  return false;
}

export function rowSelection(row: InboxListRow): InboxListItemSelection {
  return row.kind === "conversation"
    ? { kind: "conversation", id: row.conversation.id }
    : { kind: "notification", id: row.notification.id };
}

export function rowContainsSelection(row: InboxListRow, selection: InboxSelection): boolean {
  if (!selection || selection.kind === "new") {
    return false;
  }
  if (row.kind === "conversation") {
    return selection.kind === "conversation" && selection.id === row.conversation.id;
  }
  return (
    selection.kind === "notification" &&
    (selection.id === row.notification.id ||
      row.earlier.some((earlier) => earlier.id === selection.id))
  );
}
