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
import type { Icon } from "@phosphor-icons/react";
import type { MessageDescriptor } from "react-intl";

import type { IconTileTone } from "@/components/ui/icon-tile";

/** Whose work an update changes. Everyone sees only the updates for them. */
export type UpdateAudience = "manager" | "developer" | "translator" | "vendor";

export type ProductUpdate = {
  /** Lowercase letters, digits and "-". It is saved to accounts, so it never changes. */
  id: string;
  /** The day it was announced, such as "2026-12-26". */
  publishedAt: string;
  icon: Icon;
  tone: IconTileTone;
  title: MessageDescriptor;
  text: MessageDescriptor;
};

/** An update as one person sees it. */
export type ShownUpdate = ProductUpdate & {
  unread: boolean;
  /** Where they can use it. */
  href: string;
  action: MessageDescriptor;
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** After this, an update no longer asks for attention, even from someone who never opened the list. */
const UNREAD_DAYS = 30;
/** How long a feature carries its New mark when nobody opens it. */
const NEW_FEATURE_DAYS = 14;

const NEWS_SEEN = "news:";
const FEATURE_OPENED = "opened:";

/** What the account remembers once someone has opened the list: everything up to this day. */
export function newsSeenMark(updates: readonly ProductUpdate[]): string | null {
  const latest = updates
    .map((update) => update.publishedAt)
    .sort()
    .at(-1);
  return latest ? `${NEWS_SEEN}${latest}` : null;
}

/** What the account remembers once someone has opened the new feature itself. */
export function featureOpenedMark(updateId: string) {
  return `${FEATURE_OPENED}${updateId}`;
}

export type ReaderHistory = {
  /** What the account has seen so far. */
  seen: readonly string[];
  /** Someone who joined later never saw the product without it, so it isn't new to them. */
  joinedAt: Date | null;
  now: Date;
};

function isWithinDays(update: ProductUpdate, days: number, { joinedAt, now }: ReaderHistory) {
  const publishedAt = Date.parse(update.publishedAt);
  if (joinedAt && publishedAt < joinedAt.getTime()) return false;
  return now.getTime() - publishedAt < days * DAY_MS;
}

export function isUnreadUpdate(update: ProductUpdate, history: ReaderHistory) {
  return (
    isWithinDays(update, UNREAD_DAYS, history) &&
    // Days in this form sort like dates.
    !history.seen.some(
      (mark) => mark.startsWith(NEWS_SEEN) && mark.slice(NEWS_SEEN.length) >= update.publishedAt,
    )
  );
}

/** Whether the feature still carries its New mark. */
export function isNewFeature(update: ProductUpdate, history: ReaderHistory) {
  return (
    isWithinDays(update, NEW_FEATURE_DAYS, history) &&
    !history.seen.includes(featureOpenedMark(update.id))
  );
}

/** Newest first, a group for each month. Updates of one day keep their order. */
export function groupUpdatesByMonth<Update extends ProductUpdate>(updates: readonly Update[]) {
  const months = new Map<string, Update[]>();
  for (const update of updates.toSorted((a, b) => b.publishedAt.localeCompare(a.publishedAt))) {
    const month = update.publishedAt.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), update]);
  }
  return [...months].map(([month, monthUpdates]) => ({ month, updates: monthUpdates }));
}
