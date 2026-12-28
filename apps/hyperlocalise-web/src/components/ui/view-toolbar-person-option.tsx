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
import { PersonAvatar, type Person } from "@/components/ui/person-avatar";

import type { ViewToolbarFilterOption } from "./view-toolbar";

/** Someone to filter by, with their avatar. Use it for every filter field that lists people. */
export function personFilterOption({
  value,
  ...person
}: Person & {
  /** What the filter stores, when it is not the user id. */
  value?: string;
}): ViewToolbarFilterOption {
  return {
    value: value ?? person.userId ?? person.name,
    label: person.name,
    icon: <PersonAvatar {...person} size="xs" />,
  };
}
