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
import { describe, expect, it } from "vite-plus/test";

import { parseTmEntryListSearchParams } from "../store/tm-entry-list-state";
import { tmEntryViewFormat } from "./tm-entry-view-format";

const IMPORT_ID = "22222222-2222-4222-8222-222222222222";
const ENTRY_ID = "33333333-3333-4333-8333-333333333333";
const format = tmEntryViewFormat("mem_1");
const listState = (query: string) => parseTmEntryListSearchParams(new URLSearchParams(query));

describe("tmEntryViewFormat", () => {
  it("saves nothing for an unfiltered list, also on a later page with an entry open", () => {
    expect(format.write(listState(`cursor=next&entry=${ENTRY_ID}`))).toEqual({});
  });

  it("reads back what it saved, and keeps a period as a period", () => {
    const state = listState(
      "search=cart&targetLocale=fr-FR&reviewStatus=pending&modifiedFrom=last_7_days&neverSuggested=true&sort=updated_at",
    );
    const saved = format.write(state);
    expect(saved).toEqual({
      search: "cart",
      targetLocale: "fr-FR",
      reviewStatus: "pending",
      modifiedFrom: "last_7_days",
      neverSuggested: "true",
      sort: "updated_at",
    });
    expect(format.read(saved)).toEqual(state);
  });

  it("ignores values the list doesn't know", () => {
    expect(format.read({ reviewStatus: "gone", sort: 7, later: "yes" })).toEqual(listState(""));
  });

  it("shows a view of an import only in the memory it was made in", () => {
    const saved = format.write(listState(`importBatchId=${IMPORT_ID}`));
    expect(format.read(saved)).toMatchObject({ importBatchId: IMPORT_ID });
    expect(tmEntryViewFormat("mem_2").read(saved)).toBeNull();
  });
});
