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
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { useOptionalUserPreferences } from "@/components/user-preferences/user-preferences-provider";
import {
  featureOpenedMark,
  isNewFeature,
  isUnreadUpdate,
  newsSeenMark,
  type ShownUpdate,
  type UpdateAudience,
} from "@/packages/workspace/announcing-updates/product-update";

import { parseProjectRoute } from "../navigation-config";
import {
  useOptionalAppShellSession,
  type AppShellSession,
} from "../store/app-shell-session-context";
import { linkOfUpdate, updatesForAudience } from "./product-updates";

function audienceOf(session: AppShellSession | null): UpdateAudience {
  if (session?.isVendor) return "vendor";
  if (session?.canManageJobs) return "manager";
  return session?.canWriteProjects ? "developer" : "translator";
}

/** What the account has been shown. Null until it has loaded, when nothing counts as new yet. */
function useSeenHistory() {
  const preferences = useOptionalUserPreferences();
  // The day matters, not the minute, so one moment per visit is enough.
  const [now] = useState(() => new Date());
  const ready = Boolean(preferences && !preferences.isLoading && !preferences.isError);
  const seen = ready ? preferences!.preferences.editorTipsSeen : null;
  const joinedAt = preferences?.joinedAt ?? null;
  const update = preferences?.update;
  // Each mark is sent once a visit: a failed save rolls back and mustn't retry in a loop.
  const sent = useRef(new Set<string>());

  const history = useMemo(() => (seen ? { seen, joinedAt, now } : null), [joinedAt, now, seen]);
  const remember = (mark: string) => {
    if (!seen || !update || seen.includes(mark) || sent.current.has(mark)) return;
    sent.current.add(mark);
    // The provider says so when the save fails.
    void update({ editorTipsSeen: [...seen, mark] }).catch(() => undefined);
  };
  return { history, remember };
}

/** The updates for this person, with a dot on what they have not seen. */
export function useWhatsNew(organizationSlug: string) {
  const audience = audienceOf(useOptionalAppShellSession());
  const pathname = usePathname();
  const projectId = parseProjectRoute(pathname)?.projectId ?? null;
  const { history, remember } = useSeenHistory();
  // The dots stay while the list is open, though opening it is what marks the updates as seen.
  const [unreadWhenOpened, setUnreadWhenOpened] = useState<ReadonlySet<string>>(new Set());

  const all = updatesForAudience(audience);
  const unread = all.filter((update) => history && isUnreadUpdate(update, history));
  const updates: ShownUpdate[] = all.map((update) => ({
    ...update,
    ...linkOfUpdate(update.place, { organizationSlug, projectId, audience }),
    unread: unread.includes(update) || unreadWhenOpened.has(update.id),
  }));
  const markSeen = () => {
    setUnreadWhenOpened(new Set(unread.map((update) => update.id)));
    const mark = unread.length > 0 ? newsSeenMark(all) : null;
    if (mark) remember(mark);
  };

  return { audience, updates, hasUnread: unread.length > 0, markSeen };
}

/** The project pages that carry a New mark in the menu now. */
export function useNewPages(): ReadonlySet<string> {
  const audience = audienceOf(useOptionalAppShellSession());
  const { history } = useSeenHistory();
  return new Set(
    updatesForAudience(audience).flatMap((update) =>
      update.newPage && history && isNewFeature(update, history) ? [update.newPage] : [],
    ),
  );
}

/** Takes the New mark off a page once this person has opened it. */
export function useRememberOpenedPages() {
  const audience = audienceOf(useOptionalAppShellSession());
  const page = parseProjectRoute(usePathname())?.section;
  const { history, remember } = useSeenHistory();
  const opened =
    page && history
      ? updatesForAudience(audience).find(
          (update) => update.newPage === page && isNewFeature(update, history),
        )
      : undefined;
  const openedId = opened?.id;

  useEffect(() => {
    if (openedId) remember(featureOpenedMark(openedId));
    // Once for each page opened, not each time the account changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedId]);
}
