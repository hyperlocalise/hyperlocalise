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

import { patchCustomFieldValues } from "./patch-custom-field-values";

describe("patchCustomFieldValues", () => {
  const urgent = (id: string, held: object) =>
    id === "a" ? { ...held, urgent: true } : (held as never);

  it("changes one job of a list and keeps the others as they are", () => {
    const other = { id: "b", customFieldValues: { urgent: false } };
    const patched = patchCustomFieldValues(
      [{ id: "a", customFieldValues: { client: "Acme" } }, other],
      urgent,
    ) as unknown[];
    expect(patched[0]).toEqual({ id: "a", customFieldValues: { client: "Acme", urgent: true } });
    expect(patched[1]).toBe(other);
  });

  it("gives values to a project that had none", () => {
    expect(patchCustomFieldValues({ id: "a" }, urgent)).toEqual({
      id: "a",
      customFieldValues: { urgent: true },
    });
  });

  it.each([undefined, null, { jobs: [] }, [{ name: "no id" }]])(
    "returns data it doesn't know as it is",
    (data) => expect(patchCustomFieldValues(data, urgent)).toBe(data),
  );
});
