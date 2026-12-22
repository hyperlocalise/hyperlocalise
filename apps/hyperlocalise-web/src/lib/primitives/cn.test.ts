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

import { cn } from "./cn";

describe("cn", () => {
  it("treats text-2xs as a font size, not a text color", () => {
    expect(cn("text-xs text-muted-foreground", "text-2xs")).toBe("text-muted-foreground text-2xs");
    expect(cn("text-2xs", "text-sm text-foreground")).toBe("text-sm text-foreground");
  });

  it("lets a later class replace a design-system shadow, layer or motion token", () => {
    expect(cn("shadow-raised", "shadow-none")).toBe("shadow-none");
    expect(cn("shadow-sm", "shadow-floating")).toBe("shadow-floating");
    expect(cn("z-popover", "z-50")).toBe("z-50");
    expect(cn("duration-enter ease-out-quint", "duration-300 ease-linear")).toBe(
      "duration-300 ease-linear",
    );
  });

  it("keeps the exit duration next to the enter duration", () => {
    expect(cn("duration-enter data-closed:duration-exit")).toBe(
      "duration-enter data-closed:duration-exit",
    );
  });
});
