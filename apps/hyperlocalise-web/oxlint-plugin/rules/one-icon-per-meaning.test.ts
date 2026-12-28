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

describe("hyperlocalise/one-icon-per-meaning", () => {
  it("allows the icons we use, the shared list, and other libraries", () => {
    expect(
      lint(
        "one-icon-per-meaning",
        `import { GearIcon, FunnelSimpleIcon, FolderIcon } from "@phosphor-icons/react";
        import { AutomationsIcon } from "@/components/ui/app-icons";
        import { LockIcon } from "some-other-library";`,
      ),
    ).toEqual([]);
  });

  it("reports near twins from every Phosphor entry point", () => {
    expect(
      lint(
        "one-icon-per-meaning",
        `import { GearSixIcon, LockIcon as Locked } from "@phosphor-icons/react";
        import { FunnelIcon } from "@phosphor-icons/react/ssr";`,
      ),
    ).toHaveLength(3);
  });

  it("reports feature and status icons that skip the shared list", () => {
    expect(
      lint(
        "one-icon-per-meaning",
        `import { LightningIcon, LockKeyIcon, TicketIcon, CircleHalfIcon } from "@phosphor-icons/react";`,
      ),
    ).toHaveLength(4);
  });

  it("reports arrows that don't turn around in right-to-left languages", () => {
    expect(
      lint(
        "one-icon-per-meaning",
        `import { ArrowRightIcon, CaretLeftIcon, CaretDownIcon } from "@phosphor-icons/react";`,
      ),
    ).toHaveLength(2);
  });
});
