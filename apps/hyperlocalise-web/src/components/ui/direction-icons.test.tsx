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
// @vitest-environment happy-dom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { BackIcon, DisclosureIcon, ForwardIcon, NextIcon, PreviousIcon } from "./direction-icons";

const classesOf = (icon: React.ReactElement) =>
  render(icon).container.querySelector("svg")?.getAttribute("class")?.split(" ") ?? [];

describe("direction icons", () => {
  it.each([
    ["BackIcon", <BackIcon className="size-4" />],
    ["ForwardIcon", <ForwardIcon className="size-4" />],
    ["PreviousIcon", <PreviousIcon className="size-4" />],
    ["NextIcon", <NextIcon className="size-4" />],
  ])("%s turns around in right-to-left languages", (_, icon) => {
    expect(classesOf(icon)).toEqual(expect.arrayContaining(["rtl:rotate-180", "size-4"]));
  });

  it("points a disclosure down once open, in both directions", () => {
    expect(classesOf(<DisclosureIcon open={false} />)).toContain("rtl:rotate-180");
    const open = classesOf(<DisclosureIcon open />);
    expect(open).toContain("rotate-90");
    expect(open).not.toContain("rtl:rotate-180");
  });
});
