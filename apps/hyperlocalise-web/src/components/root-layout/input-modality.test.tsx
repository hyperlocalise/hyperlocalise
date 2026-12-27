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
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it } from "vite-plus/test";

import { InputModality } from "./input-modality";

afterEach(cleanup);

it("marks the document from a key press until the pointer is used", () => {
  const { dataset } = document.documentElement;
  const view = render(<InputModality />);
  expect(dataset.inputModality).toBeUndefined();

  fireEvent.keyDown(document.body, { key: "Enter" });
  expect(dataset.inputModality).toBe("keyboard");

  fireEvent.pointerDown(document.body);
  expect(dataset.inputModality).toBeUndefined();

  fireEvent.keyDown(document.body, { key: "Enter" });
  view.unmount();
  expect(dataset.inputModality).toBeUndefined();
});
