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
import type { ComponentProps, ReactNode } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { Text } from "./typography";
import { useIsPhone } from "./use-is-phone";
import { useTableRowSize } from "./use-table-layout";

/**
 * A text in a column of a list, as tall as the rows are: one line, or two in large rows. All of it
 * shows on hover while it is cut off, and on phones, where the row has room.
 */
export function CellText({
  tone = "content",
  font,
  lang,
  children,
}: Pick<ComponentProps<typeof Text>, "tone" | "font"> & {
  /** For text that isn't in the language of the app: from `contentLang`, or "" when nobody knows. */
  lang?: string;
  children: ReactNode;
}) {
  const isCompact = useTableRowSize() === "compact";
  const isPhone = useIsPhone();
  const direction = lang === undefined ? {} : ({ dir: "auto", lang } as const);
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger
        render={
          <Text
            tagName="span"
            display="block"
            size="small"
            tone={tone}
            font={font}
            breakBehavior="anywhere"
            lineClamp={isPhone ? undefined : isCompact ? 1 : 2}
            {...direction}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>
        <span {...direction}>{children}</span>
      </TooltipContent>
    </Tooltip>
  );
}
