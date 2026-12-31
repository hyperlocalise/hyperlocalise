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
import { IconTile } from "@/components/ui/icon-tile";

const TONES = [
  "category-1",
  "category-2",
  "category-3",
  "category-4",
  "category-5",
  "category-6",
  "category-7",
] as const;

/** The first letter of a domain in its own color, so people find it again at a glance. */
export function DomainTile({ domainKey, large = false }: { domainKey: string; large?: boolean }) {
  let hash = 0;
  for (const character of domainKey) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return (
    <IconTile size={large ? "sm" : "2xs"} tone={TONES[hash % TONES.length]}>
      {domainKey
        .replace(/^www\./, "")
        .slice(0, 1)
        .toUpperCase()}
    </IconTile>
  );
}
