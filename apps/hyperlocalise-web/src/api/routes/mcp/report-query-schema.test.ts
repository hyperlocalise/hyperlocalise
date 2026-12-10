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
import { REPORT_QUERY_SCHEMAS } from "./report-query-schema";

describe("get_report raw report queries", () => {
  it("sends breakdowns and step weights as go-svc's groupBy and stepWeights text", () => {
    const parsed = REPORT_QUERY_SCHEMAS.volume.parse({
      breakdowns: ["targetLocale", "person"],
      stepWeights: { post_edit: 1, translate: 0.5 },
      interval: "week",
      weekStart: "friday",
    });
    expect(parsed).toMatchObject({
      groupBy: "targetLocale,person",
      stepWeights: "post_edit:1,translate:0.5",
      interval: "week",
      weekStart: "friday",
      mode: "finished",
    });
    expect(parsed).not.toHaveProperty("breakdowns");
  });

  it("leaves groupBy to go-svc's default unless breakdowns are given, and [] is none", () => {
    expect(REPORT_QUERY_SCHEMAS.delivery.parse({})).not.toHaveProperty("groupBy");
    expect(REPORT_QUERY_SCHEMAS["mt-usage"].parse({ breakdowns: [] })).toMatchObject({
      groupBy: "",
    });
  });

  it("refuses what go-svc refuses", () => {
    const refused = [
      REPORT_QUERY_SCHEMAS.volume.safeParse({ breakdowns: ["engine"] }),
      REPORT_QUERY_SCHEMAS.volume.safeParse({ breakdowns: ["person", "person"] }),
      REPORT_QUERY_SCHEMAS.volume.safeParse({ breakdowns: ["client"] }),
      REPORT_QUERY_SCHEMAS.volume.safeParse({ clientField: "Client Name" }),
      REPORT_QUERY_SCHEMAS.volume.safeParse({ stepWeights: { review: 1 } }),
      REPORT_QUERY_SCHEMAS["mt-usage"].safeParse({ breakdowns: ["vendor"] }),
      REPORT_QUERY_SCHEMAS.delivery.safeParse({ dateBy: "created" }),
      REPORT_QUERY_SCHEMAS.activity.safeParse({ weekStart: "funday" }),
    ];
    for (const result of refused) expect(result.success).toBe(false);
    expect(
      REPORT_QUERY_SCHEMAS.volume.safeParse({ breakdowns: ["client"], clientField: "client" })
        .success,
    ).toBe(true);
  });
});
