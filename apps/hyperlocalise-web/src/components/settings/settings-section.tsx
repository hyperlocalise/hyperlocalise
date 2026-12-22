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

export function SettingsSection({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex w-full flex-col", className)}>
      <h2
        className={cn(
          "text-base leading-5 font-semibold text-foreground",
          !description && "pb-3.5",
        )}
      >
        {title}
      </h2>
      {description ? (
        <p className="pt-1 pb-3.5 text-sm leading-5 text-muted-foreground">{description}</p>
      ) : null}
      <Box display="flex" width="full" flexDirection="column">
        {children}
      </Box>
    </section>
  );
}
