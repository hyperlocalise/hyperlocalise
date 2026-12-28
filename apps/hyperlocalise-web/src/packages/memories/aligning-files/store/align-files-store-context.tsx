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
import { createContext, useContext, useState, type ReactNode } from "react";

import { AlignFilesStore } from "./align-files-store";

const AlignFilesStoreContext = createContext<AlignFilesStore | null>(null);

export function AlignFilesStoreProvider({
  store: givenStore,
  sourceLocale,
  targetLocale,
  children,
}: {
  /** Stories and tests can pass a store that is already in the state they show. */
  store?: AlignFilesStore;
  /** The languages chosen at first. */
  sourceLocale: string;
  targetLocale: string;
  children: ReactNode;
}) {
  const [store] = useState(() => givenStore ?? new AlignFilesStore({ sourceLocale, targetLocale }));
  return (
    <AlignFilesStoreContext.Provider value={store}>{children}</AlignFilesStoreContext.Provider>
  );
}

export function useAlignFilesStore() {
  const store = useContext(AlignFilesStoreContext);
  if (!store) throw new Error("useAlignFilesStore must be used within AlignFilesStoreProvider");
  return store;
}
