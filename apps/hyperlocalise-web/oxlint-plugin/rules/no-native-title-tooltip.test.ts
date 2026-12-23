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

import { lint } from "../test/lint.ts";

describe("hyperlocalise/no-native-title-tooltip", () => {
  it("allows titles of components, and of elements that are named by them", () => {
    expect(
      lint(
        "no-native-title-tooltip",
        `const a = <SettingsSection title="Members" />;
        const b = <iframe title="Preview" />;`,
      ),
    ).toEqual([]);
  });

  it("reports a title on any other element", () => {
    expect(
      lint(
        "no-native-title-tooltip",
        `const a = <button title="Save">S</button>;
        const b = <span title={name}>{name}</span>;`,
      ),
    ).toHaveLength(2);
  });

  it("reports a title on our components that pass it to their element", () => {
    expect(
      lint(
        "no-native-title-tooltip",
        `const a = <Button title="Save">S</Button>;
        const b = <Text title={name}>{name}</Text>;`,
      ),
    ).toHaveLength(2);
  });
});
