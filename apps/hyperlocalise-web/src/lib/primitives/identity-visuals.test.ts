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

import { identityInitials } from "./identity-visuals";

describe("identityInitials", () => {
  it.each([
    ["Mina Chen", "MC"],
    ["Jo", "J"],
    ["Christopher Alexander Montgomery III", "CM"],
    ["Sam Park, Jr.", "SP"],
    ["Aleksandra Wiśniewska-Kowalczyk", "AW"],
    ["Élodie Østergård", "ÉØ"],
    ["🦊 Fox", "F"],
    ["李小龙", "李"],
    ["mina.chen@example.com", "MC"],
    ["mina-chen@example.com", "MC"],
    ["linguist_7@example.com", "L7"],
    ["  ", "?"],
    ["🦊", "?"],
  ])("%s is %s", (name, initials) => {
    expect(identityInitials(name)).toBe(initials);
  });
});
