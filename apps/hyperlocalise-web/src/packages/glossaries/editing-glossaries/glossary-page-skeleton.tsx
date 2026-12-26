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
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";

function TermStatusSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-border-faint bg-muted-faint px-2",
        compact ? "h-5" : "h-7 w-full",
      )}
      aria-hidden="true"
    >
      <Skeleton shape="round" size={compact ? 2.5 : 3} />
      <Skeleton height={2.5} width={compact ? 14 : 20} />
    </span>
  );
}

/** The page of a glossary while it loads. */
export function GlossaryPageSkeleton() {
  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="page"
      display="flex"
      flexDirection="column"
      spacing="3u"
      aria-busy="true"
    >
      <Rows tagName="section" spacing="1.5u">
        <Skeleton height={8} width={24} />
        <Row spacing="1u" alignY="center">
          <Skeleton shape="tile" size={5} />
          <Skeleton shape="round" height={5} width={20} />
          <Skeleton shape="round" height={5} width={24} />
          <Skeleton shape="round" height={5} width={24} />
        </Row>
        <Skeleton height={8} width={64} />
        <Skeleton height={4} width="full" maxWidth={168} />
        <Skeleton height={7} width={72} />
      </Rows>
      <Rows tagName="section" spacing="2u">
        <Row spacing="2u" alignX="spaceBetween" alignY="start" width="auto">
          <Box display="grid" spacing="1u" minWidth="0" flexSize="grow">
            <Skeleton height={4} width={24} />
            <Skeleton height={3} width={72} maxWidth="full" />
          </Box>
          <Skeleton height={9} width={32} />
        </Row>
        <Box overflow="hidden" borderRadius="medium" border="standard">
          <div className="grid sm:min-w-[760px] grid-cols-[1.4fr_2fr_1fr_1fr_1fr] gap-4 border-b border-border bg-muted-faint px-3 py-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} height={3} width={20} maxWidth="full" />
            ))}
          </div>
          {Array.from({ length: 10 }).map((_, index) => (
            <div
              key={index}
              className="grid sm:min-w-[760px] grid-cols-[1.4fr_2fr_1fr_1fr_1fr] gap-4 border-b border-border px-3 py-4 last:border-b-0"
            >
              <Row spacing="1u" alignY="center" width="auto">
                <Skeleton height={4} width={36} maxWidth="full" />
                <TermStatusSkeleton compact />
              </Row>
              <Skeleton height={4} width="full" maxWidth={80} />
              <Skeleton height={4} width={24} maxWidth="full" />
              <Skeleton height={4} width={28} maxWidth="full" />
              <Skeleton height={4} width={28} maxWidth="full" />
            </div>
          ))}
        </Box>
      </Rows>
    </Box>
  );
}
