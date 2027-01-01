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
import { useEffect, useRef, useState } from "react";

import { useHarmoniaReads, type OpenItem } from "./harmonia-provider";

/** Someone else who has the same job or query open. */
export type ItemPerson = {
  userId: string;
  /** Empty when they have not set one. */
  name: string;
  /** They have typed something that is not saved yet. */
  editing: boolean;
};

const NOBODY: readonly ItemPerson[] = [];

/**
 * Who else has a job or query open, and tells them that this person has. Empty without live sync.
 * Leave `id` out while the page is loading.
 */
export function useItemPeople({
  kind,
  projectId,
  id,
  editing = false,
}: Omit<OpenItem, "id"> & { id: string | undefined; editing?: boolean }) {
  const reads = useHarmoniaReads();
  const [people, setPeople] = useState(NOBODY);
  const opened = useRef<ReturnType<NonNullable<typeof reads>["openItem"]> | null>(null);

  useEffect(() => {
    if (!reads || !id) return;
    const item = reads.openItem({ kind, projectId, id }, (peers) => {
      // One person can have it open in several tabs.
      const byId = new Map<string, ItemPerson>();
      for (const peer of peers) {
        const other = byId.get(peer.userId);
        byId.set(peer.userId, {
          userId: peer.userId,
          name: peer.userName.trim(),
          editing: peer.editing || (other?.editing ?? false),
        });
      }
      setPeople([...byId.values()].sort((a, b) => (a.userId < b.userId ? -1 : 1)));
    });
    opened.current = item;
    return () => {
      opened.current = null;
      item.close();
      setPeople(NOBODY);
    };
  }, [id, kind, projectId, reads]);

  useEffect(() => {
    opened.current?.setEditing(editing);
  }, [editing, id, kind, projectId, reads]);

  return people;
}
