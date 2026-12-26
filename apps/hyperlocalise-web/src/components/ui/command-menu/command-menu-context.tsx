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
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { CommandMenuController } from "./command-menu-controller";
import { CommandMenuStore, type CommandMenuSection } from "./command-menu-store";

const CommandMenuContext = createContext<CommandMenuStore | null>(null);

/** Holds one command menu. `storageKey` keeps recent commands apart, such as per workspace. */
export function CommandMenuProvider({
  storageKey,
  children,
}: {
  storageKey: string;
  children: ReactNode;
}) {
  const [store] = useState(() => new CommandMenuStore());
  const controller = useMemo(
    () => new CommandMenuController(store, storageKey),
    [store, storageKey],
  );

  useEffect(() => {
    controller.start();
    return () => controller.dispose();
  }, [controller]);

  return <CommandMenuContext.Provider value={store}>{children}</CommandMenuContext.Provider>;
}

export function useCommandMenu(): CommandMenuStore {
  const store = useContext(CommandMenuContext);
  if (!store) {
    throw new Error("useCommandMenu must be used within CommandMenuProvider");
  }
  return store;
}

/**
 * Adds a section of commands while the calling component is mounted. Memoize the section, because
 * a new object registers again. Pass null to add nothing, such as before data loads. Outside a
 * `CommandMenuProvider` it does nothing, so shared components can call it anywhere.
 *
 * ```tsx
 * const section = useMemo<CommandMenuSection>(() => ({
 *   id: "glossary",
 *   label: intl.formatMessage(messages.section),
 *   priority: COMMAND_MENU_PRIORITY.page,
 *   commands: [{ id: "glossary.add-term", label: "Add term", icon: PlusIcon, run: openAddTerm }],
 * }), [intl, openAddTerm]);
 * useCommandMenuSection(section);
 * ```
 */
export function useCommandMenuSection(section: CommandMenuSection | null) {
  const store = useContext(CommandMenuContext);
  useLayoutEffect(() => {
    if (!store || !section) {
      return;
    }
    return store.registerSection(section);
  }, [store, section]);
}
