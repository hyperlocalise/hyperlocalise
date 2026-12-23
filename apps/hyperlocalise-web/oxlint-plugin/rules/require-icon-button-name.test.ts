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

const rule = "require-icon-button-name";

describe("hyperlocalise/require-icon-button-name", () => {
  it("allows icon buttons with a name", () => {
    expect(
      lint(
        rule,
        `const a = <Button size="icon" aria-label={label}><XIcon /></Button>;
         const b = <Button size="icon-sm"><XIcon /><VisuallyHidden>{label}</VisuallyHidden></Button>;
         const c = <Button size="icon"><XIcon />{open ? <span className="sr-only">Close</span> : null}</Button>;
         const d = <Button size="icon" render={<a href="/" aria-label={label} />}><XIcon /></Button>;
         const e = <Button size="icon" {...props}><XIcon /></Button>;`,
      ),
    ).toEqual([]);
  });

  it("allows a name from the element that renders the button", () => {
    expect(
      lint(
        rule,
        `const a = <Trigger aria-label={label} render={<Button size="icon" />}><XIcon /></Trigger>;
         const b = <Trigger render={<Button size="icon" />}><XIcon /><VisuallyHidden>{label}</VisuallyHidden></Trigger>;`,
      ),
    ).toEqual([]);
  });

  it("skips hidden buttons and buttons with text", () => {
    expect(
      lint(
        rule,
        `const a = <Button size="icon" aria-hidden tabIndex={-1}><XIcon /></Button>;
         const b = <Button size="sm"><XIcon /> Close</Button>;`,
      ),
    ).toEqual([]);
  });

  it("reports icon buttons without a name", () => {
    expect(
      lint(
        rule,
        `const a = <Button size="icon"><XIcon /></Button>;
         const b = <Button size="icon-sm">{open ? <EyeIcon /> : <EyeSlashIcon />}</Button>;
         const c = <Trigger render={<Button size="icon-xs" />}><XIcon /></Trigger>;`,
      ),
    ).toHaveLength(3);
  });
});
