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
import { useIntl } from "react-intl";

import { List } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { contentEditorWorkspaceSkeletonMessages } from "./content-editor-workspace-skeleton.messages";

export function ContentEditorEditorPanelSkeleton() {
  const intl = useIntl();

  return (
    <Box
      role="status"
      display="flex"
      height="full"
      minHeight="0"
      flexDirection="column"
      background="canvas"
      aria-busy="true"
      aria-label={intl.formatMessage(contentEditorWorkspaceSkeletonMessages.loadingEditor)}
    >
      <Box
        display="flex"
        flexSize="fixed"
        flexWrap="wrap"
        alignX="spaceBetween"
        alignY="center"
        spacing="1.5u"
        border="bottom"
        paddingX={{ base: "2u", large: "2.5u" }}
        paddingY="1.5u"
      >
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          <Skeleton shape="round" height={4} width={16} />
          <Skeleton shape="tile" height={5} width={20} />
        </Row>
        <Row spacing="0.5u" alignY="center" width="auto">
          <Skeleton shape="tile" size={8} />
          <Skeleton shape="tile" size={8} />
          <Skeleton shape="tile" size={8} />
        </Row>
      </Box>

      <Box minHeight="0" flexSize="grow" overflow="scrollY" scrollbarGutter="both">
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-5 sm:px-6 lg:space-y-7 lg:px-8 lg:py-8">
          <Rows tagName="section" spacing="1.5u">
            <Skeleton shape="round" height={3} width={24} />
            <Skeleton height={20} width="full" />
          </Rows>

          <Rows tagName="section" spacing="1.5u">
            <Skeleton shape="round" height={3} width={28} />
            <Skeleton height={32} width="full" />
          </Rows>

          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            <Skeleton shape="tile" height={9} width={24} />
            <Skeleton shape="tile" height={9} width={28} />
            <Skeleton shape="tile" height={9} width={20} />
          </Row>

          <Rows tagName="section" spacing="1.5u">
            <Skeleton shape="round" height={3} width={32} />
            <Box borderRadius="panel" border="standard" background="muted">
              <Rows spacing="0" dividers>
                {[0, 1, 2].map((item) => (
                  <Box
                    key={item}
                    display="flex"
                    alignY="start"
                    spacing="1.5u"
                    paddingX="1.5u"
                    paddingY="1.5u"
                  >
                    <Skeleton shape="round" size={4} fixed />
                    <Box
                      minWidth="0"
                      flexSize="grow"
                      display="flex"
                      flexDirection="column"
                      spacing="1u"
                    >
                      <Skeleton shape="round" height={4} width={36} />
                      <Skeleton shape="round" height={3} width="10/12" />
                    </Box>
                  </Box>
                ))}
              </Rows>
            </Box>
          </Rows>

          <Box
            tagName="section"
            border="top"
            paddingTop="2.5u"
            display="flex"
            flexDirection="column"
            spacing="1.5u"
          >
            <Row spacing="1u" alignX="spaceBetween" alignY="center">
              <Skeleton shape="round" height={3} width={20} />
              <Skeleton shape="round" height={3} width={6} />
            </Row>
            <List spacing="1.5u">
              {[0, 1].map((item) => (
                <Box
                  tagName="li"
                  key={item}
                  borderRadius="medium"
                  border="standard"
                  padding="1.5u"
                  display="flex"
                  flexDirection="column"
                  spacing="1u"
                >
                  <Skeleton shape="round" height={3} width={24} />
                  <Skeleton shape="round" height={4} width="full" />
                </Box>
              ))}
            </List>
          </Box>
        </div>
      </Box>
    </Box>
  );
}

export function ContentEditorIntelligencePanelSkeleton() {
  const intl = useIntl();

  return (
    <div
      role="status"
      className="flex h-full min-h-0 flex-col bg-background lg:border-s lg:border-border"
      aria-busy="true"
      aria-label={intl.formatMessage(contentEditorWorkspaceSkeletonMessages.loadingIntelligence)}
    >
      <Box flexSize="fixed" border="bottom" paddingX="2u" paddingY="1.5u">
        <Skeleton shape="round" height={4} width={32} />
        <Box paddingTop="1u">
          <Skeleton shape="round" height={3} width="full" maxWidth={80} />
        </Box>
      </Box>
      <Box
        minHeight="0"
        flexSize="grow"
        overflow="scrollY"
        padding="2u"
        display="flex"
        flexDirection="column"
        spacing="2.5u"
      >
        {[0, 1, 2].map((item) => (
          <Rows key={item} spacing="1u">
            <Skeleton shape="round" height={3} width={28} />
            <Skeleton height={16} width="full" />
          </Rows>
        ))}
      </Box>
    </div>
  );
}

export function ContentEditorCompactWorkspaceSkeleton() {
  return (
    <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column" overflow="hidden">
      <Box flexSize="fixed" border="bottom" paddingX="2u" paddingY="1.5u">
        <Row spacing="1.5u" alignX="spaceBetween" alignY="start">
          <Box minWidth="0" flexSize="grow" display="flex" flexDirection="column" spacing="0.5u">
            <Skeleton shape="round" height={4} width={14} />
            <Skeleton shape="round" height={5} width={32} />
          </Box>
        </Row>
      </Box>

      <div className="mx-4 mt-3 grid h-10 grid-cols-3 gap-1 rounded-lg bg-muted p-1">
        <Skeleton shape="tile" height="full" />
        <Skeleton shape="tile" height="full" />
        <Skeleton shape="tile" height="full" />
      </div>

      <Box minHeight="0" flexSize="grow" overflow="hidden" paddingTop="1.5u">
        <ContentEditorEditorPanelSkeleton />
      </Box>
    </Box>
  );
}
