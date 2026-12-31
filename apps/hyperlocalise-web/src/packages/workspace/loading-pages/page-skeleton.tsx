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
import { PageShell } from "@/components/ui/page-shell";
import { Skeleton } from "@/components/ui/skeleton";

const ROW_COUNT = 8;
const FIELD_COUNT = 4;
const MENU_ITEM_COUNT = 10;

/** A page with a toolbar and a list, while the server answers. Most workspace pages have it. */
export function ListPageSkeleton() {
  return (
    <PageShell aria-busy="true" minWidth="0">
      <Row spacing="2u" alignX="spaceBetween" alignY="center">
        <Skeleton shape="control" height={9} width={64} maxWidth="1/2" />
        <Skeleton shape="control" height={9} width={28} fixed />
      </Row>
      <Box overflow="hidden" borderRadius="medium" border="standard">
        <Rows spacing="0">
          {Array.from({ length: ROW_COUNT }).map((_, index) => (
            <Box key={index} padding="2u">
              <Row spacing="2u" alignY="center">
                <Skeleton shape="tile" size={5} fixed />
                <Skeleton shape="round" height={4} width="1/3" />
                <Box flexSize="grow" />
                <Skeleton shape="round" height={4} width={24} hideBelow="small" />
                <Skeleton shape="round" height={4} width={16} fixed />
              </Row>
            </Box>
          ))}
        </Rows>
      </Box>
    </PageShell>
  );
}

/** A settings page, a title above a short form, while the server answers. */
export function SettingsPageSkeleton() {
  return (
    <Box tagName="main" width="full" maxWidth="form" aria-busy="true">
      <Rows spacing="4u">
        <Rows spacing="1u">
          <Skeleton shape="round" height={6} width={40} />
          <Skeleton shape="round" height={4} width={80} maxWidth="full" />
        </Rows>
        {Array.from({ length: FIELD_COUNT }).map((_, index) => (
          <Rows key={index} spacing="1u">
            <Skeleton shape="round" height={4} width={28} />
            <Skeleton shape="control" height={9} width="full" />
          </Rows>
        ))}
      </Rows>
    </Box>
  );
}

/** The menu of the settings, as wide as the real one so the page beside it stays in place. */
export function SettingsMenuSkeleton() {
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- the exact width of `SettingsMenu`, which Box has no size for
    <div
      aria-hidden="true"
      className="w-full overflow-hidden border-b border-border bg-sidebar px-4 py-3 md:h-full md:w-[14.5rem] md:border-e md:border-b-0 md:py-6"
    >
      <Rows spacing="2u">
        {Array.from({ length: MENU_ITEM_COUNT }).map((_, index) => (
          <Skeleton
            key={index}
            shape="round"
            height={4}
            width="3/4"
            hideBelow={index === 0 ? undefined : "medium"}
          />
        ))}
      </Rows>
    </div>
  );
}
