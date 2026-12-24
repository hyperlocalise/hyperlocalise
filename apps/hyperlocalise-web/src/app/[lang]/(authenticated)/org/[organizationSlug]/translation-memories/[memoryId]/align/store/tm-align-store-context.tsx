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

import { TmAlignStore } from "./tm-align-store";

const TmAlignStoreContext = createContext<TmAlignStore | null>(null);

export function TmAlignStoreProvider({
  store: givenStore,
  sourceLocale,
  targetLocale,
  children,
}: {
  /** Stories and tests can pass a store that is already in the state they show. */
  store?: TmAlignStore;
  /** The languages chosen at first. */
  sourceLocale: string;
  targetLocale: string;
  children: ReactNode;
}) {
  const [store] = useState(() => givenStore ?? new TmAlignStore({ sourceLocale, targetLocale }));
  return <TmAlignStoreContext.Provider value={store}>{children}</TmAlignStoreContext.Provider>;
}

export function useTmAlignStore() {
  const store = useContext(TmAlignStoreContext);
  if (!store) throw new Error("useTmAlignStore must be used within TmAlignStoreProvider");
  return store;
}
