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

import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { contentEditorWorkspaceSkeletonMessages } from "./content-editor-workspace-skeleton.messages";

export function ContentEditorEditorPanelSkeleton() {
  const intl = useIntl();

  return (
    <Box
      display="flex"
      height="full"
      minHeight="0"
      flexDirection="column"
      background="canvas"
      aria-busy="true"
      aria-label={intl.formatMessage(contentEditorWorkspaceSkeletonMessages.loadingEditor)}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 lg:px-5">
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          <Skeleton shape="round" height={4} width={16} />
          <Skeleton shape="tile" height={5} width={20} />
        </Row>
        <Row spacing="0.5u" alignY="center" width="auto">
          <Skeleton shape="tile" size={8} />
          <Skeleton shape="tile" size={8} />
          <Skeleton shape="tile" size={8} />
        </Row>
      </div>

      <Box minHeight="0" flexSize="grow" overflow="scrollY" scrollbarGutter="both">
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-5 sm:px-6 lg:space-y-7 lg:px-8 lg:py-8">
          <section className="space-y-3">
            <Skeleton shape="round" height={3} width={24} />
            <Skeleton height={20} width="full" />
          </section>

          <section className="space-y-3">
            <Skeleton shape="round" height={3} width={28} />
            <Skeleton height={32} width="full" />
          </section>

          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            <Skeleton shape="tile" height={9} width={24} />
            <Skeleton shape="tile" height={9} width={28} />
            <Skeleton shape="tile" height={9} width={20} />
          </Row>

          <section className="space-y-3">
            <Skeleton shape="round" height={3} width={32} />
            <div className="space-y-0 divide-y divide-border rounded-xl border border-border bg-muted">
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
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton shape="round" height={4} width={36} />
                    <Skeleton shape="round" height={3} width="10/12" />
                  </div>
                </Box>
              ))}
            </div>
          </section>

          <section className="space-y-3 border-t border-border pt-5">
            <Row spacing="1u" alignX="spaceBetween" alignY="center">
              <Skeleton shape="round" height={3} width={20} />
              <Skeleton shape="round" height={3} width={6} />
            </Row>
            <ul className="space-y-3">
              {[0, 1].map((item) => (
                <li key={item} className="space-y-2 rounded-lg border border-border p-3">
                  <Skeleton shape="round" height={3} width={24} />
                  <Skeleton shape="round" height={4} width="full" />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </Box>
    </Box>
  );
}

export function ContentEditorIntelligencePanelSkeleton() {
  const intl = useIntl();

  return (
    <div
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
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {[0, 1, 2].map((item) => (
          <div key={item} className="space-y-2">
            <Skeleton shape="round" height={3} width={28} />
            <Skeleton height={16} width="full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ContentEditorCompactWorkspaceSkeleton() {
  return (
    <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column" overflow="hidden">
      <Box flexSize="fixed" border="bottom" paddingX="2u" paddingY="1.5u">
        <Row spacing="1.5u" alignX="spaceBetween" alignY="start">
          <div className="min-w-0 flex-1 space-y-1">
            <Skeleton shape="round" height={4} width={14} />
            <Skeleton shape="round" height={5} width={32} />
          </div>
        </Row>
      </Box>

      <div className="mx-4 mt-3 grid h-10 grid-cols-3 gap-1 rounded-lg bg-muted p-1">
        <Skeleton shape="tile" height="full" />
        <Skeleton shape="tile" height="full" />
        <Skeleton shape="tile" height="full" />
      </div>

      <div className="mt-3 min-h-0 flex-1 overflow-hidden">
        <ContentEditorEditorPanelSkeleton />
      </div>
    </Box>
  );
}
