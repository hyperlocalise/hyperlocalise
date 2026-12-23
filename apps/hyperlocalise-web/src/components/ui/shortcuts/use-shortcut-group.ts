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
import { useEffect, useRef } from "react";

import { bindShortcut } from "./bind-shortcut";
import { shortcutStore, type ShortcutGroup } from "./shortcut-store";

/**
 * Lists shortcuts under `?` while the component is mounted, and runs the ones that have a `run`.
 * The newest handlers always run, so neither they nor the group need to be stable. Pass null for
 * none.
 */
export function useShortcutGroup(group: ShortcutGroup | null) {
  const latest = useRef(group);
  useEffect(() => {
    latest.current = group;
  });

  // Functions drop out of JSON, so this changes only with what people see or press.
  const listed = group && JSON.stringify(group);
  useEffect(() => {
    const current = latest.current;
    if (!listed || !current) {
      return;
    }
    const stops = [
      shortcutStore.register({
        ...current,
        settings: current.settings?.map((setting) => ({
          ...setting,
          onCheckedChange: (checked: boolean) =>
            latest.current?.settings?.find(({ id }) => id === setting.id)?.onCheckedChange(checked),
        })),
      }),
    ];
    for (const shortcut of current.shortcuts) {
      if (shortcut.run) {
        stops.push(
          bindShortcut(shortcut, (event) =>
            latest.current?.shortcuts.find(({ id }) => id === shortcut.id)?.run?.(event),
          ),
        );
      }
    }
    return () => stops.forEach((stop) => stop());
  }, [listed]);
}
