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

import { ChoosingStore } from "./choosing-store";

const ChoosingStoreContext = createContext<ChoosingStore | null>(null);

export function ChoosingStoreProvider({
  store: givenStore,
  children,
}: {
  /** Stories and tests can pass a store that is already in the state they show. */
  store?: ChoosingStore;
  children: ReactNode;
}) {
  const [store] = useState(() => givenStore ?? new ChoosingStore());
  return <ChoosingStoreContext.Provider value={store}>{children}</ChoosingStoreContext.Provider>;
}

export function useChoosingStore() {
  const store = useContext(ChoosingStoreContext);
  if (!store) throw new Error("useChoosingStore must be used within ChoosingStoreProvider");
  return store;
}
