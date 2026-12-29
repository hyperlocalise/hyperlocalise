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
import { useLayoutEffect, useState, type ComponentProps } from "react";
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Grid, type GridTemplate } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";

import type { BrowsedFile } from "./browsed-file";
import { projectFilesTableMessages as messages } from "./project-files-table.messages";
import { ProjectFilesTree } from "./project-files-tree";
import {
  TREE_COLUMNS,
  TREE_COLUMNS_WIDTH_PX,
  TREE_END_SPACE_PX,
} from "./arranging-rows/project-files-tree-styles";

/** Below this the names have less room than the columns, so each file gets two lines instead. */
const MINIMUM_NAME_WIDTH_PX = 240;

/** Measured before the first paint, so that the list never shows in the other layout first. */
function useHasColumns(endSpace: number) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!element) return;
    const sync = () => setWidth(element.getBoundingClientRect().width);
    sync();
    const resizeObserver = new ResizeObserver(sync);
    resizeObserver.observe(element);
    return () => resizeObserver.disconnect();
  }, [element]);
  return {
    ref: setElement,
    hasColumns:
      width === null ? null : width >= MINIMUM_NAME_WIDTH_PX + TREE_COLUMNS_WIDTH_PX + endSpace,
  };
}

const endSpaceOf = (hasMenu: boolean) =>
  hasMenu ? TREE_END_SPACE_PX.withMenu : TREE_END_SPACE_PX.withoutMenu;

/** The project's files with a column for each thing to know about them, or two lines where narrow. */
export function ProjectFilesTable<File extends BrowsedFile>(
  props: Omit<ComponentProps<typeof ProjectFilesTree<File>>, "fillHeight" | "layout">,
) {
  const endSpace = endSpaceOf(Boolean(props.fileActions));
  const { hasColumns, ref } = useHasColumns(endSpace);
  const layout = hasColumns ? "columns" : "phone";

  return (
    <Rows spacing="0" ref={ref}>
      {hasColumns ? <ProjectFilesTableHeader endSpace={endSpace} /> : null}
      {hasColumns === null ? null : <ProjectFilesTree {...props} key={layout} layout={layout} />}
    </Rows>
  );
}

/** Stands where the rows will be, so that nothing moves when they arrive. */
export function ProjectFilesTableLoading({ rows }: { rows: number }) {
  const endSpace = endSpaceOf(true);
  const { hasColumns, ref } = useHasColumns(endSpace);
  const columns = columnsOf(endSpace);

  return (
    <Rows spacing="0" ref={ref} aria-hidden>
      {hasColumns ? <ProjectFilesTableHeader endSpace={endSpace} /> : null}
      {hasColumns === null
        ? null
        : Array.from({ length: rows }, (_, row) => (
            <Box
              key={row}
              display="flex"
              alignY="center"
              minHeight={hasColumns ? "bar" : "header"}
              paddingStart="1u"
            >
              <Grid columns={hasColumns ? columns : ["fill"]} alignY="center">
                <Box display="flex" alignY="center" spacing="1u">
                  <Skeleton shape="tile" size={5} fixed />
                  <Skeleton shape="round" height={3} width={`${45 - (row % 3) * 10}%`} />
                </Box>
                {hasColumns
                  ? TREE_COLUMNS.map(({ id, align }) => (
                      <Skeleton
                        key={id}
                        shape="round"
                        height={3}
                        width={id === "translated" ? "80%" : "50%"}
                        align={align}
                      />
                    ))
                  : null}
              </Grid>
            </Box>
          ))}
    </Rows>
  );
}

const columnsOf = (endSpace: number): GridTemplate => [
  "fill",
  ...TREE_COLUMNS.map(({ width }) => `${width}px` as const),
  `${endSpace}px`,
];

/** Lines up with the parts of a row, which are placed from its end. */
function ProjectFilesTableHeader({ endSpace }: { endSpace: number }) {
  return (
    <Box border="bottom" paddingStart="1u" paddingY="1u">
      <Grid columns={columnsOf(endSpace)}>
        <TypographyP size="xsmall" tone="subtle">
          <FormattedMessage {...messages.name} />
        </TypographyP>
        {TREE_COLUMNS.map(({ id, align }) => (
          // The status starts after its circle.
          <Box key={id} paddingStart={id === "status" ? "3u" : undefined}>
            <TypographyP size="xsmall" tone="subtle" alignment={align} lineClamp={1}>
              <FormattedMessage {...messages[id]} />
            </TypographyP>
          </Box>
        ))}
      </Grid>
    </Box>
  );
}
