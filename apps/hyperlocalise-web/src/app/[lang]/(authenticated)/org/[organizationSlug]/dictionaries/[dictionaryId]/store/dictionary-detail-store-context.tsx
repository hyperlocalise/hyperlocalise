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

import { DictionaryDetailStore } from "./dictionary-detail-store";

const DictionaryDetailStoreContext = createContext<DictionaryDetailStore | null>(null);

export function DictionaryDetailStoreProvider({
  store: givenStore,
  children,
}: {
  /** Stories and tests can pass a store that is already in the state they show. */
  store?: DictionaryDetailStore;
  children: ReactNode;
}) {
  const [store] = useState(() => givenStore ?? new DictionaryDetailStore());
  return (
    <DictionaryDetailStoreContext.Provider value={store}>
      {children}
    </DictionaryDetailStoreContext.Provider>
  );
}

export function useDictionaryDetailStore() {
  const store = useContext(DictionaryDetailStoreContext);
  if (!store) {
    throw new Error("useDictionaryDetailStore must be used within DictionaryDetailStoreProvider");
  }
  return store;
}
