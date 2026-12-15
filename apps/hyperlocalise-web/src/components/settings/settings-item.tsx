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

export function SettingsItem({
  label,
  description,
  htmlFor,
  children,
  className,
}: {
  label: string;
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
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {htmlFor ? (
          <label
            htmlFor={htmlFor}
            className="text-[15px] leading-[22px] font-medium text-foreground"
          >
            {label}
          </label>
        ) : (
          <span className="text-[15px] leading-[22px] font-medium text-foreground">{label}</span>
        )}
        {description ? (
          <p className="text-sm leading-5 text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children ? <div className="flex shrink-0 items-center gap-2">{children}</div> : null}
    </div>
  );
}
