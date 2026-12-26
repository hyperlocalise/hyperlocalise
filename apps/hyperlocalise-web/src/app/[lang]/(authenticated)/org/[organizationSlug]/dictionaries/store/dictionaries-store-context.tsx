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

import { DictionariesPageStore } from "./dictionaries-page-store";

const DictionariesPageStoreContext = createContext<DictionariesPageStore | null>(null);

export function DictionariesPageStoreProvider({
  store: givenStore,
  children,
}: {
  /** Stories and tests can pass a store that is already in the state they show. */
  store?: DictionariesPageStore;
  children: ReactNode;
}) {
  const [store] = useState(() => givenStore ?? new DictionariesPageStore());
  return (
    <DictionariesPageStoreContext.Provider value={store}>
      {children}
    </DictionariesPageStoreContext.Provider>
  );
}

export function useDictionariesPageStore() {
  const store = useContext(DictionariesPageStoreContext);
  if (!store) {
    throw new Error("useDictionariesPageStore must be used within DictionariesPageStoreProvider");
  }
  return store;
}
