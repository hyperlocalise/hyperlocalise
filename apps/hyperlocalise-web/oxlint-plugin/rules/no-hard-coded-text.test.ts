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

const rule = "no-hard-coded-text";

describe("hyperlocalise/no-hard-coded-text", () => {
  it("allows messages, symbols, code and addresses", () => {
    expect(
      lint(
        rule,
        `const a = <p><FormattedMessage id="a" defaultMessage="Save" description="Save button" /> · </p>;
         const b = <Input placeholder={intl.formatMessage(messages.name)} label={label} />;
         const c = <p><code>npm install</code> <Kbd>esc</Kbd></p>;
         const d = <Input placeholder="https://example.com/hook" />;
         const e = <Input placeholder="name@company.com" title={open ? "japan-checkout" : undefined} />;
         const f = <Input className="grid gap-2" type="text" />;`,
      ),
    ).toEqual([]);
  });

  it("reports text between tags", () => {
    expect(
      lint(
        rule,
        `const a = <p>Save changes</p>;
         const b = <p>{open ? "Close" : "Open"}</p>;
         const c = <p>{label ?? "Untitled"}</p>;
         const d = <p>{\`\${count} files\`}</p>;`,
      ),
    ).toHaveLength(5);
  });

  it("reports text in props that people see or hear", () => {
    expect(
      lint(
        rule,
        `const a = <Input placeholder="Search projects" />;
         const b = <Button aria-label="Close" />;
         const c = <Button pendingLabel={saving ?? "Saving"} />;
         const d = <img alt="Preview" />;`,
      ),
    ).toHaveLength(4);
  });

  it("skips words on the allow list, but not the text around them", () => {
    const options = { allow: ["UTC"] };
    expect(lint(rule, `const a = <p>UTC ·</p>;`, options)).toEqual([]);
    expect(lint(rule, `const a = <p>Times in UTC</p>;`, options)).toHaveLength(1);
  });
});
