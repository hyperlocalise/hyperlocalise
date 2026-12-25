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
import type { ReactNode } from "react";

import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

export function SettingsItem({
  label,
  done,
  description,
  htmlFor,
  children,
  className,
}: {
  label: ReactNode;
  /** The `markAt()` of `useDoneMark`, beside the label so that the control keeps its width. */
  done?: ReactNode;
  description?: string;
  htmlFor?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex w-full items-center justify-between gap-6 border-t border-border py-4",
        className,
      )}
    >
      <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.5u">
        <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u">
          {htmlFor ? (
            <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
              {label}
            </label>
          ) : (
            <Text tagName="span" size="small" weight="medium" tone="content">
              {label}
            </Text>
          )}
          {done}
        </Box>
        {description ? (
          <Text size="small" tone="subtle">
            {description}
          </Text>
        ) : null}
      </Box>
      {children ? (
        <Box display="flex" flexSize="fixed" alignY="center" spacing="1u">
          {children}
        </Box>
      ) : null}
    </div>
  );
}
