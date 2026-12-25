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
"use client";

import type { ReactNode } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";

/** Which parts of the content are synced, such as collections or folders. */
export function ContentChecklist({
  legend,
  description,
  options,
  checkedIds,
  disabled,
  onCheckedIdsChange,
}: {
  legend: ReactNode;
  description?: ReactNode;
  options: readonly { id: string; name: string; slug: string }[];
  checkedIds: readonly string[];
  disabled: boolean;
  onCheckedIdsChange: (ids: string[]) => void;
}) {
  return (
    <FieldSet density="compact">
      <FieldLegend variant="label">{legend}</FieldLegend>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      <ScrollArea overscroll="contain" maxHeight="small" frame="outline">
        <Box display="flex" flexDirection="column" spacing="1u" padding="1.5u">
          {options.map((option) => (
            <label key={option.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={checkedIds.includes(option.id)}
                disabled={disabled}
                onCheckedChange={(checked) =>
                  onCheckedIdsChange(
                    checked === true
                      ? [...checkedIds, option.id]
                      : checkedIds.filter((id) => id !== option.id),
                  )
                }
              />
              <Text tagName="span" size="inherit">
                {option.name}{" "}
                <Text tagName="span" tone="subtle" size="inherit">
                  ({option.slug})
                </Text>
              </Text>
            </label>
          ))}
        </Box>
      </ScrollArea>
    </FieldSet>
  );
}
