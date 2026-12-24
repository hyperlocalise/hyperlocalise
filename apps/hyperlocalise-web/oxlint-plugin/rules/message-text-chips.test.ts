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

const RULE = "message-text-chips";

describe("hyperlocalise/message-text-chips", () => {
  it("allows the shared component, and texts that are not shown", () => {
    expect(
      lint(
        RULE,
        `const a = <MessageText text={entry.sourceText} source={sourceText} />;
        const b = <p>{entry.targetText.length}</p>;
        const c = <TooltipContent>{entry.sourceText}</TooltipContent>;
        const d = <p>{title}</p>;`,
      ),
    ).toEqual([]);
  });

  it("reports a source text or a translation drawn as plain text", () => {
    expect(
      lint(
        RULE,
        `const a = <Text>{sourceText}</Text>;
        const b = <td>{match.entry.targetText}</td>;
        const c = <>{entry?.targetText}</>;
        const d = <p>{formatInternalMarkupForDisplay(piece)}</p>;`,
      ),
    ).toHaveLength(4);
  });
});
