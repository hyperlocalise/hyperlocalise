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

import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { describe, expect, it } from "vite-plus/test";

import { GlossaryConceptSchema } from "./gen/harmonia/v1/entities_pb";
import { createGlossaryLookup } from "./synced-glossary";

type Init = Exclude<MessageInitShape<typeof GlossaryConceptSchema>, { $typeName: string }>;
const concept = (term: string, targets: string[], init: Init = {}) =>
  create(GlossaryConceptSchema, {
    id: term,
    sources: [{ id: `${term}-id`, term, includeWordForms: true }],
    targets: targets.map((target) => ({ term: target })),
    ...init,
  });
const found = (concepts: ReturnType<typeof concept>[], text: string) =>
  createGlossaryLookup(concepts)(text).map(({ source, target }) => [source, target]);

describe("createGlossaryLookup", () => {
  it("matches whole words, word forms and case as the term says", () => {
    const terms = [
      concept("refund", ["remboursement"]),
      concept("art", ["art"]),
      concept("Pay", ["Pay"], {
        sources: [{ id: "pay", term: "Pay", caseSensitive: true, includeWordForms: true }],
      }),
      concept("ticket", ["billet"], {
        sources: [{ id: "ticket", term: "ticket", includeWordForms: false }],
      }),
    ];
    expect(found(terms, "Start: pay for tickets and Refunds")).toEqual([
      ["refund", "remboursement"],
    ]);
    expect(found(terms, "Pay for a ticket")).toEqual([
      ["Pay", "Pay"],
      ["ticket", "billet"],
    ]);
  });

  it("does not match a shorter word, since the REST lookup does not", () => {
    expect(found([concept("booking", ["réservation"])], "Book a room")).toEqual([]);
  });

  it("lists a term once for each translation, and once without any", () => {
    const terms = [
      concept("cart", [], { targets: [{ term: "panier" }, { term: "chariot", forbidden: true }] }),
      concept("order", []),
    ];
    expect(createGlossaryLookup(terms)("cart order")).toEqual([
      { id: "cart-id", source: "cart", target: "panier", forbidden: false, approved: true },
      { id: "cart-id", source: "cart", target: "chariot", forbidden: true, approved: false },
      { id: "order-id", source: "order", target: "", forbidden: false, approved: false },
    ]);
  });

  it("hides a term that a higher-priority glossary translates", () => {
    const low = concept("Cart", ["chariot"], { id: "low", priority: 2 });
    expect(found([low, concept("cart", ["panier"], { priority: 1 })], "cart")).toEqual([
      ["cart", "panier"],
    ]);
    expect(found([low, concept("cart", [], { priority: 1 })], "cart")).toEqual([
      ["cart", ""],
      ["Cart", "chariot"],
    ]);
  });

  it("answers no more than 20 terms", () => {
    const terms = Array.from({ length: 30 }, (_, index) => concept(`w${index}`, ["x"]));
    expect(found(terms, terms.map(({ id }) => id).join(" "))).toHaveLength(20);
  });
});
