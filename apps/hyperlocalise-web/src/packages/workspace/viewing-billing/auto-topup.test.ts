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

import { autoTopupMistakes, draftOf, settingsOf } from "./auto-topup";

const draft = { enabled: true, threshold: "5", amount: "20", monthlyLimit: "100" };

describe("autoTopupMistakes", () => {
  it.each([
    [{}, []],
    [{ monthlyLimit: " " }, []],
    [{ threshold: "0" }, ["threshold"]],
    [{ threshold: "" }, ["threshold"]],
    [{ amount: "9" }, ["amount"]],
    [{ amount: "10.5" }, ["amount"]],
    [{ amount: "1001" }, ["amount"]],
    [{ monthlyLimit: "19" }, ["monthlyLimit"]],
    [{ monthlyLimit: "-1" }, ["monthlyLimit"]],
  ])("finds what can't be saved in %j", (change, wrong) => {
    const mistakes = autoTopupMistakes({ ...draft, ...change });
    expect(Object.entries(mistakes).flatMap(([field, isWrong]) => (isWrong ? field : []))).toEqual(
      wrong,
    );
  });

  it("keeps settings as they are from the draft and back", () => {
    for (const monthlyLimit of ["100", ""]) {
      const settings = settingsOf({ ...draft, monthlyLimit });
      expect(draftOf(settings)).toEqual({ ...draft, monthlyLimit });
    }
    expect(draftOf(null).enabled).toBe(false);
  });
});
