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
import { defineMessages } from "react-intl";

export const listPaginationMessages = defineMessages({
  paginationLabel: {
    defaultMessage: "Pagination",
    id: "o3p71/uZL5",
    description: "Accessible label for the Releases page pagination controls",
  },
  paginationSummary: {
    defaultMessage: "{start}–{end} of {total}",
    id: "e1B3gUK8Pv",
    description: "Range of rows shown on the current page of a Releases page table",
  },
  previousPage: {
    defaultMessage: "Previous page",
    id: "2ZgeAgNXl3",
    description: "Button that shows the previous page of a Releases page table",
  },
  nextPage: {
    defaultMessage: "Next page",
    id: "TXSylA6G5j",
    description: "Button that shows the next page of a Releases page table",
  },
});
