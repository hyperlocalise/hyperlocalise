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

import {
  compareInUse,
  matchesSearch,
  placeOf,
  type ListedIntegration,
} from "./integrations-listing";

const slack: ListedIntegration = {
  name: "Slack",
  description: "Messages to our agent",
  categoryId: "collaboration",
  categoryName: "Collaboration",
  isInUse: true,
  needsAttention: false,
  isLoading: false,
  comingSoon: false,
};

describe("placeOf", () => {
  it("moves a connected product under In use once every product is loaded", () => {
    expect(placeOf(slack, false, "")).toBe("category");
    expect(placeOf(slack, true, "")).toBe("in-use");
    expect(placeOf({ ...slack, isInUse: false }, true, "")).toBe("category");
  });

  it("keeps what is still to come apart", () => {
    expect(placeOf({ ...slack, isInUse: false, comingSoon: true }, true, "")).toBe("soon");
  });

  it("hides what the search leaves out", () => {
    expect(placeOf(slack, true, "github")).toBe("hidden");
  });
});

describe("matchesSearch", () => {
  it("finds a product by its name, what it does and its category, in any order", () => {
    expect(matchesSearch(slack, "SLA")).toBe(true);
    expect(matchesSearch(slack, "agent slack")).toBe(true);
    expect(matchesSearch(slack, "collab")).toBe(true);
    expect(matchesSearch(slack, "slack github")).toBe(false);
  });
});

describe("compareInUse", () => {
  it("puts what stopped working first, then goes by name", () => {
    const github = { ...slack, name: "GitHub" };
    const zendesk = { ...slack, name: "Zendesk", needsAttention: true };
    expect([slack, zendesk, github].toSorted(compareInUse)).toEqual([zendesk, github, slack]);
  });
});
