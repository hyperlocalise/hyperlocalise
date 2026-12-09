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

import { jobTemplateBodySchema, jobTemplateUpdateSchema } from "./job-template-types";

const steps = [{ id: "pe", step: "post_edit", assignment: { mode: "unassigned" } }];

describe("job template schemas", () => {
  it("defaults the description and head on create", () => {
    expect(jobTemplateBodySchema.parse({ name: "TEP", steps })).toMatchObject({
      description: "",
      head: "none",
    });
  });

  it("leaves out of an update the fields the body left out", () => {
    expect(jobTemplateUpdateSchema.parse({ expectedRevision: 2, name: "TEP v2" })).toEqual({
      expectedRevision: 2,
      name: "TEP v2",
    });
  });
});
