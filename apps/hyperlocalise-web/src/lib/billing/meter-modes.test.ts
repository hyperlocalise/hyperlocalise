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

import { meterPlan, parseMeterModes } from "./meter-modes";

describe("meter modes", () => {
  it("says what each call site does", () => {
    const modes = parseMeterModes(" web-chat=shadow, translation-job=live ,email=off,");
    expect(meterPlan(modes, "web-chat")).toEqual({ records: true, chargesOldWay: true });
    expect(meterPlan(modes, "translation-job")).toEqual({ records: true, chargesOldWay: false });
    expect(meterPlan(modes, "email")).toEqual({ records: false, chargesOldWay: true });
    expect(meterPlan(modes, "not-listed")).toEqual({ records: false, chargesOldWay: true });
  });

  it.each(["web-chat", "web-chat=on", "=live", "a=live,a=off"])("refuses %s", (value) => {
    expect(() => parseMeterModes(value)).toThrow("USAGE_METER_MODES");
  });
});
