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

const rule = "require-field-name";

describe("hyperlocalise/require-field-name", () => {
  it("allows fields with a name or an id for their label", () => {
    expect(
      lint(
        rule,
        `const a = <Input aria-label={label} />;
         const b = <Textarea aria-labelledby={id} />;
         const c = <SelectTrigger id={id}><SelectValue /></SelectTrigger>;
         const d = <Switch {...props} />;`,
      ),
    ).toEqual([]);
  });

  it("allows fields inside a label or a Field", () => {
    expect(
      lint(
        rule,
        `const a = <Field><FieldLabel>Name</FieldLabel><Input /></Field>;
         const b = <label>Name <input /></label>;
         const c = <FilterField label={label}><Select><SelectTrigger /></Select></FilterField>;`,
      ),
    ).toEqual([]);
  });

  it("skips hidden and decorative fields, and fields that another element renders", () => {
    expect(
      lint(
        rule,
        `const a = <input type="hidden" name="id" />;
         const b = <input type="file" hidden />;
         const c = <Checkbox decorative />;
         const d = <PopoverAnchor aria-label={label} render={<Input />} />;`,
      ),
    ).toEqual([]);
  });

  it("reports fields without a name, also when they have a placeholder", () => {
    expect(
      lint(
        rule,
        `const a = <Input placeholder={hint} />;
         const b = <Select><SelectTrigger><SelectValue /></SelectTrigger></Select>;
         const c = <div><Label>Name</Label><Textarea /></div>;
         const d = <input type="text" />;`,
      ),
    ).toHaveLength(4);
  });
});
