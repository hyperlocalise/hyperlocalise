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

const check = (jsx: string) => lint("view-only-fields", `export const Form = () => ${jsx};`);

describe("hyperlocalise/view-only-fields", () => {
  it.each([
    "<ViewOnlyFields when={!canManage}><Input value={name} /></ViewOnlyFields>",
    // Off for everyone for a moment.
    "<Switch checked={on} disabled={pending || isError} />",
    // Needs another setting first.
    "<Input value={address} disabled={!agent.enabled} />",
    // A button is left out with `EditOnly`, or says why it is off.
    "<Button disabled={!canManage}>Save</Button>",
    "<Input value={name} disabled={canEdit && pending} />",
  ])("allows %s", (jsx) => {
    expect(check(jsx)).toEqual([]);
  });

  it.each([
    "<Input value={name} disabled={!canManage} />",
    "<Input value={name} disabled={!editable} />",
    "<Switch checked={on} disabled={isLoading || pending || !canManage} />",
    "<Select value={value} disabled={!permissions.canEditProject} />",
    "<Textarea value={text} disabled={readOnly} />",
  ])("reports %s", (jsx) => {
    expect(check(jsx)).toHaveLength(1);
  });
});
