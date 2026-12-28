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
import { useEffect, useState, type ComponentProps } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Grid, type GridTemplate } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { SearchField } from "@/components/ui/search-field";
import { TypographyP } from "@/components/ui/typography";

import type { BrowsedFile } from "./browsed-file";
import { projectFilesTableMessages as messages } from "./project-files-table.messages";
import { ProjectFilesTree } from "./project-files-tree";
import { projectFilesTreeMessages } from "./project-files-tree.messages";
import {
  TREE_COLUMNS,
  TREE_COLUMNS_WIDTH_PX,
  TREE_END_SPACE_PX,
} from "./arranging-rows/project-files-tree-styles";

/** Below this the names have less room than the columns, so each file gets two lines instead. */
const MINIMUM_NAME_WIDTH_PX = 280;

function useWidth() {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    if (!element) return;
    const sync = () => setWidth(element.getBoundingClientRect().width);
    sync();
    const resizeObserver = new ResizeObserver(sync);
    resizeObserver.observe(element);
    return () => resizeObserver.disconnect();
  }, [element]);
  return { width, ref: setElement };
}

/** The project's files with a column for each thing to know about them, or two lines where narrow. */
export function ProjectFilesTable<File extends BrowsedFile>(
  props: Omit<
    ComponentProps<typeof ProjectFilesTree<File>>,
    "fillHeight" | "layout" | "searchQuery" | "onClearSearch"
  >,
) {
  const intl = useIntl();
  const [searchQuery, setSearchQuery] = useState("");
  const { width, ref } = useWidth();
  const endSpace = props.fileActions ? TREE_END_SPACE_PX.withMenu : TREE_END_SPACE_PX.withoutMenu;
  const hasColumns =
    width !== null && width >= MINIMUM_NAME_WIDTH_PX + TREE_COLUMNS_WIDTH_PX + endSpace;
  const layout = hasColumns ? "columns" : "lines";
  const searchLabel = intl.formatMessage(projectFilesTreeMessages.searchFiles);

  return (
    <Rows spacing="1u" ref={ref}>
      <SearchField
        size="sm"
        value={searchQuery}
        onValueChange={setSearchQuery}
        label={searchLabel}
        placeholder={searchLabel}
      />
      {hasColumns ? <ProjectFilesTableHeader endSpace={endSpace} /> : null}
      {width === null ? null : (
        <ProjectFilesTree
          {...props}
          key={layout}
          layout={layout}
          searchQuery={searchQuery}
          onClearSearch={() => setSearchQuery("")}
        />
      )}
    </Rows>
  );
}

/** Lines up with the parts of a row, which are placed from its end. */
function ProjectFilesTableHeader({ endSpace }: { endSpace: number }) {
  const columns: GridTemplate = [
    "fill",
    ...TREE_COLUMNS.map(({ width }) => `${width}px` as const),
    `${endSpace}px`,
  ];
  return (
    <Box border="bottom" paddingStart="1u" paddingBottom="1u">
      <Grid columns={columns}>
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
