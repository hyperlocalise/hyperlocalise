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

const rule = "no-raw-html";

describe("hyperlocalise/no-raw-html", () => {
  it("reports raw layout, text and list tags", () => {
    expect(
      lint(
        rule,
        `const a = <div><section /><span>{x}</span></div>;
         const b = <h2 className="text-lg">{x}</h2>;
         const c = <ul><li>{x}</li></ul>;`,
      ),
    ).toHaveLength(6);
  });

  it("allows components and tags that have no replacement", () => {
    expect(
      lint(
        rule,
        `const a = <Rows spacing="1u"><Text>{x}</Text><Motion.div /></Rows>;
         const b = <form><img alt="" src={x} /><svg><path /></svg></form>;`,
      ),
    ).toEqual([]);
  });

  it("allows elements placed on top of other content", () => {
    expect(
      lint(
        rule,
        `const a = <div className="absolute inset-0" />;
         const b = <span className={cn("size-2", open ? "fixed top-0" : null)} />;
         const c = <div className={\`absolute \${x}\`} />;`,
      ),
    ).toEqual([]);
    expect(
      lint(rule, `const a = <div className="md:absolute" />; const b = <p title="fixed" />;`),
    ).toHaveLength(2);
  });

  it("lets an older file keep its count, and reports it once above that", () => {
    const options = { counts: { "example.tsx": 2 } };
    expect(lint(rule, `const a = <div><p /></div>;`, options)).toEqual([]);
    expect(lint(rule, `const a = <div />;`, options)).toEqual([]);

    const reports = lint(rule, `const a = <div><p /><p /></div>;`, options);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toContain("has 3 raw layout and text tags, and may have 2");
  });

  it("leaves disabled tags out of the count, and their comments count as used", () => {
    const options = { counts: { "example.tsx": 1 } };
    const disabled = `
      // oxlint-disable-next-line hyperlocalise/no-raw-html -- the editor needs a plain element
      const a = <div ref={editor} />;
      const b = <div />; // oxlint-disable-line hyperlocalise/no-raw-html
      const c = (
        <Rows>
          {/* oxlint-disable-next-line hyperlocalise/no-raw-html -- same */}
          <span ref={editor} />
        </Rows>
      );`;
    expect(lint(rule, disabled)).toEqual([]);
    expect(lint(rule, `${disabled}\nconst d = <p />;`, options)).toEqual([]);
    expect(lint(rule, `${disabled}\nconst d = <p><p /></p>;`, options)).toHaveLength(1);
  });

  it("follows a comment that disables the whole file", () => {
    const comment = "/* oxlint-disable hyperlocalise/no-raw-html -- sample page */";
    expect(lint(rule, `${comment}\nconst a = <div><p /></div>;`)).toEqual([]);
  });
});
