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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import {
  customFieldValuesFixture,
  jobFieldsFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";

import { fieldSearchText, groupByField, sortByField, toggleFieldFilter } from "./field-list";
import { readFieldSort, readHiddenFieldIds, writeFieldSort } from "./field-table-view";

const intl = createIntl({ locale: "en-US" });
const [client, order, , budget] = jobFieldsFixture;
const [northwind, bluebird] = client!.options;

const row = (name: string, values = {}) => ({ name, values });
const names = (rows: readonly { name: string }[]) => rows.map(({ name }) => name);

describe("sortByField", () => {
  const sorted = (fieldId: string, descending: boolean, rows: ReturnType<typeof row>[]) =>
    names(sortByField(rows, jobFieldsFixture, { fieldId, descending }, intl));

  it("keeps rows without a value last both ways", () => {
    const rows = [
      row("none"),
      row("big", { [budget!.id]: 100 }),
      row("small", { [budget!.id]: 20 }),
    ];
    expect(sorted(budget!.id, false, rows)).toEqual(["small", "big", "none"]);
    expect(sorted(budget!.id, true, rows)).toEqual(["big", "small", "none"]);
  });

  it("sorts choices in the order of the field, not of the alphabet", () => {
    const rows = [
      row("b", { [client!.id]: bluebird!.id }),
      row("n", { [client!.id]: northwind!.id }),
    ];
    expect(sorted(client!.id, false, rows)).toEqual(["n", "b"]);
  });

  it("sorts numbers inside text by their value", () => {
    const rows = [row("ten", { [order!.id]: "PO 10" }), row("nine", { [order!.id]: "PO 9" })];
    expect(sorted(order!.id, false, rows)).toEqual(["nine", "ten"]);
  });

  it("leaves the rows alone for a field that is gone", () => {
    const rows = [row("b"), row("a")];
    expect(sorted("gone", false, rows)).toEqual(["b", "a"]);
  });
});

describe("groupByField", () => {
  it("follows the order of the choices, leaves out empty ones and puts the rest last", () => {
    const groups = groupByField(
      [
        row("none"),
        row("b", { [client!.id]: bluebird!.id }),
        row("n", { [client!.id]: northwind!.id }),
        row("deleted choice", { [client!.id]: "gone" }),
      ],
      client!,
    );
    expect(groups.map(({ option, rows }) => [option?.value ?? null, names(rows)])).toEqual([
      ["Northwind", ["n"]],
      ["Bluebird Travel", ["b"]],
      [null, ["none", "deleted choice"]],
    ]);
  });
});

it("adds a filter and takes it off again", () => {
  const added = toggleFieldFilter([], "a", "1");
  expect(added).toEqual([{ fieldId: "a", value: "1" }]);
  expect(toggleFieldFilter(added, "a", "1")).toEqual([]);
});

it("finds a row by the name of its choice", () => {
  expect(fieldSearchText(jobFieldsFixture, customFieldValuesFixture, intl)).toContain("Northwind");
});

describe("what is kept in the address and the browser", () => {
  it("reads the sort it wrote", () => {
    const sort = { fieldId: client!.id, descending: true };
    expect(readFieldSort(writeFieldSort(sort))).toEqual(sort);
    expect(readFieldSort("-name")).toBeNull();
    expect(readFieldSort(null)).toBeNull();
  });

  it("ignores hidden columns it can't read", () => {
    expect(readHiddenFieldIds('["a", 1]')).toEqual(["a"]);
    expect(readHiddenFieldIds("{")).toEqual([]);
    expect(readHiddenFieldIds(null)).toEqual([]);
  });
});
