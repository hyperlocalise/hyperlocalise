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

import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { PageShell } from "@/components/ui/page-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { ContentEditorQueueSkeletonList } from "../browsing-strings/string-list-skeleton";
import {
  ContentEditorCompactWorkspaceSkeleton,
  ContentEditorIntelligencePanelSkeleton,
} from "./panel-skeletons";

/** The icons beside the panels: the files on one side, the string's details on the other. */
function PanelIcons({ icons }: { icons: number }) {
  return (
    <Box
      display="flex"
      flexSize="fixed"
      flexDirection="column"
      alignY="center"
      spacing="3u"
      paddingY="2u"
      background="muted"
      overflow="hidden"
    >
      {Array.from({ length: icons }, (_, index) => (
        <Skeleton key={index} shape="tile" size={4} fixed />
      ))}
    </Box>
  );
}

/** The editor as it opens for most people: the files, the strings side by side, the details. */
function SideBySideSkeleton() {
  return (
    <Box display="flex" flexDirection="column" flexSize="fill" hideBelow="large" aria-hidden>
      <Box
        display="flex"
        alignY="center"
        flexSize="fixed"
        minHeight="header"
        spacing="2u"
        paddingX="2u"
        border="bottom"
      >
        <Skeleton shape="round" height={4} width={36} fixed />
        <Skeleton shape="control" height={8} width="full" />
        <Skeleton shape="round" height={4} width={32} fixed />
      </Box>
      <Box display="grid" flexSize="fill" overflow="hidden">
        <Grid columns={["46px", "19fr", "45fr", "28fr", "46px"]} alignY="stretch">
          <PanelIcons icons={2} />
          <Box minWidth="0">
            <ContentEditorIntelligencePanelSkeleton />
          </Box>
          <Box minWidth="0" display="flex" flexDirection="column" border="start">
            <Box display="flex" alignY="center" flexSize="fixed" minHeight="header" paddingX="2u">
              <Skeleton shape="control" height={7} width={32} />
            </Box>
            <ContentEditorQueueSkeletonList />
          </Box>
          <Box minWidth="0">
            <ContentEditorIntelligencePanelSkeleton />
          </Box>
          <PanelIcons icons={12} />
        </Grid>
      </Box>
    </Box>
  );
}

/**
 * The page of the content editor until it knows which file and language to open. It is what
 * `loading.tsx` shows too, so people see one shape until the strings are there.
 */
export function ContentEditorPageLoading({
  label,
}: {
  /** What is loading, for screen readers. */
  label?: ReactNode;
}) {
  return (
    <PageShell layout="panes" aria-busy="true">
      {label ? (
        <VisuallyHidden tagName="div" role="status">
          {label}
        </VisuallyHidden>
      ) : null}
      <SideBySideSkeleton />
      <Box display="flex" flexDirection="column" flexSize="fill" hideAbove="large" aria-hidden>
        <ContentEditorCompactWorkspaceSkeleton />
      </Box>
    </PageShell>
  );
}
