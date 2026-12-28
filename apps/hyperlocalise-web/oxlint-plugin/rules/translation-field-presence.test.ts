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

const RULE = "translation-field-presence";

describe("hyperlocalise/translation-field-presence", () => {
  it("allows a field in its frame, and one drawn for a caller that has it", () => {
    expect(
      lint(
        RULE,
        `const field = (
          <ContentEditorPresenceField segmentIds={[id]} targetLocale="de">
            <ContentEditorPluralFormsGate
              renderRaw={() => <ContentEditorTargetEditor value={text} />}
            />
          </ContentEditorPresenceField>
        );
        const drawn = (props) => <ContentEditorTargetEditor {...props} />;`,
      ),
    ).toEqual([]);
  });

  it("finds the frame around a field that is kept in a variable first", () => {
    const row = (cell: string) =>
      `function Row() {
        const field = <ContentEditorTargetEditor value={text} />;
        return <li>${cell}</li>;
      }`;
    expect(
      lint(RULE, row("<ContentEditorPresenceField>{field}</ContentEditorPresenceField>")),
    ).toEqual([]);
    expect(lint(RULE, row("{field}"))).toHaveLength(1);
  });

  it("reports a field on its own", () => {
    expect(
      lint(RULE, `const field = <Box><ContentEditorTargetEditor value={text} /></Box>;`),
    ).toHaveLength(1);
  });
});
