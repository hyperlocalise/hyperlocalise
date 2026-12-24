// @vitest-environment happy-dom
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
import { render } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { ChangedText, type ChangedTextProps } from "./changed-text";

function marks(props: ChangedTextProps) {
  const { container } = render(
    <IntlProvider locale="en" onError={() => {}}>
      <ChangedText {...props} />
    </IntlProvider>,
  );
  const texts = (selector: string) =>
    [...container.querySelectorAll(selector)].map((mark) => mark.lastChild?.textContent);
  return {
    removed: texts("del"),
    added: texts("ins"),
    arrow: container.querySelector("svg") !== null,
  };
}

describe("ChangedText", () => {
  it("marks only the words that changed", () => {
    expect(marks({ before: "Your cart is empty", after: "Your basket is empty" })).toEqual({
      removed: ["cart"],
      added: ["basket"],
      arrow: false,
    });
  });

  it("shows both texts whole when they share too little to compare", () => {
    expect(marks({ before: "Payment page", after: "Button on the cart page" })).toEqual({
      removed: ["Payment page"],
      added: ["Button on the cart page"],
      arrow: true,
    });
  });

  it("never splits a whole value", () => {
    expect(marks({ whole: true, before: "Dec 28, 2026", after: "Dec 30, 2026" })).toEqual({
      removed: ["Dec 28, 2026"],
      added: ["Dec 30, 2026"],
      arrow: true,
    });
  });

  it("marks one side only when the other is empty", () => {
    expect(marks({ before: null, after: "New" })).toEqual({
      removed: [],
      added: ["New"],
      arrow: false,
    });
    expect(marks({ whole: true, before: "Old", after: "" })).toEqual({
      removed: ["Old"],
      added: [],
      arrow: false,
    });
  });

  it("shows one version for a column of its own", () => {
    const texts = { before: "Your cart is empty", after: "Your basket is empty" };
    expect(marks({ ...texts, show: "before" })).toMatchObject({ removed: ["cart"], added: [] });
    expect(marks({ ...texts, show: "after" })).toMatchObject({ removed: [], added: ["basket"] });
  });

  it("marks nothing when the text is the same", () => {
    expect(marks({ whole: true, before: "Same", after: "Same" })).toEqual({
      removed: [],
      added: [],
      arrow: false,
    });
  });
});
