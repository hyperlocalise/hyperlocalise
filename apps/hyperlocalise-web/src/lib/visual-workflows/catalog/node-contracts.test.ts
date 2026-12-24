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

import { matchesWorkflowType, NODE_CONTRACTS } from "./node-contracts";

/** Triggers and steps whose outputs follow their settings declare no complete sample. */
const samples = Object.entries(NODE_CONTRACTS).filter(
  ([type, contract]) => type.startsWith("action.") && Object.keys(contract.mock).length > 0,
);

describe("node contracts", () => {
  it.each(samples)("the sample output of %s is one the step may return", (_type, contract) => {
    const refused = contract.outputs.filter((field) => {
      const value = contract.mock[field.path];
      if (value === undefined || value === null) return !field.optional;
      return !matchesWorkflowType(value, field.type);
    });

    expect(refused.map((field) => field.path)).toEqual([]);
  });

  // A step that made tasks and then failed on its own output would make them again on a new run.
  it.each(["action.crowdin_create_task", "action.tms_create_job"] as const)(
    "%s may return no due date",
    (type) => {
      const dueAt = NODE_CONTRACTS[type].outputs.find((field) => field.path === "dueAt");

      expect(dueAt?.optional).toBe(true);
    },
  );
});
