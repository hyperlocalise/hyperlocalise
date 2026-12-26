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
import { NoValue } from "@/components/ui/no-value";
import { type IntlShape, useIntl } from "react-intl";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { PostEditBands, PostEditBucket } from "@/packages/reports/measuring-work/match-bands";

import { postEditBandsTableMessages as messages } from "./post-edit-bands-table.messages";
import { formatCount, formatShare } from "./report-format";

/** Post-edit bands, the lightest edit first; "" is work with no given text to compare. */
const POST_EDIT_BUCKETS: readonly PostEditBucket[] = [
  "100",
  "95-99",
  "85-94",
  "75-84",
  "50-74",
  "new",
  "",
];

const POST_EDIT_MESSAGES = {
  "100": messages.postEdit_100,
  "95-99": messages["postEdit_95-99"],
  "85-94": messages["postEdit_85-94"],
  "75-84": messages["postEdit_75-84"],
  "50-74": messages["postEdit_50-74"],
  new: messages.postEdit_new,
  "": messages.postEdit_none,
} as const satisfies Record<PostEditBucket, unknown>;

function postEditBandLabel(intl: IntlShape, bucket: PostEditBucket) {
  return intl.formatMessage(POST_EDIT_MESSAGES[bucket]);
}

/** Finished units by post-edit band, with each band's share; bands with none are left out. */
export function PostEditBandsTable({ bands, total }: { bands: PostEditBands; total: number }) {
  const intl = useIntl();
  const shown = POST_EDIT_BUCKETS.filter((bucket) => (bands[bucket] ?? 0) > 0);
  return (
    <Table
      stickyFirstColumn
      density="compact"
      rowHover
      aria-label={intl.formatMessage(messages.postEditTableLabel)}
    >
      <TableHeader>
        <TableRow>
          <TableHead>{intl.formatMessage(messages.bandColumn)}</TableHead>
          <TableHead numeric>{intl.formatMessage(messages.unitsColumn)}</TableHead>
          <TableHead numeric>{intl.formatMessage(messages.shareColumn)}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {shown.map((bucket) => (
          <TableRow key={bucket || "none"}>
            <TableCell>{postEditBandLabel(intl, bucket)}</TableCell>
            <TableCell numeric>{formatCount(intl, bands[bucket] ?? 0)}</TableCell>
            <TableCell numeric>
              {total > 0 ? formatShare(intl, (bands[bucket] ?? 0) / total) : <NoValue />}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
