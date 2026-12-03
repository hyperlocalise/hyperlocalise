import { createContext } from "preact";
import { useContext } from "preact/hooks";

import type { PluginStore } from "./plugin-store";

export const StoreContext = createContext<PluginStore | null>(null);

export function useStore(): PluginStore {
  const store = useContext(StoreContext);
  if (!store) {
    throw new Error("useStore must be used inside StoreContext.Provider.");
  }
  return store;
}
