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

const IMPORT = 'import { Avatar, AvatarFallback } from "@/components/ui/avatar";\n';
const check = (jsx: string, imports = IMPORT) =>
  lint("person-avatar", `${imports}export const Row = () => ${jsx};`);

describe("hyperlocalise/person-avatar", () => {
  it.each([
    "<PersonAvatar userId={user.id} name={user.name} />",
    "<Avatar><AvatarFallback><UnicornIcon /></AvatarFallback></Avatar>",
    "<Avatar>\n<AvatarFallback>\n<ChatCircleIcon />\n</AvatarFallback>\n</Avatar>",
  ])("allows %s", (jsx) => {
    expect(check(jsx)).toEqual([]);
  });

  it.each([
    "<Avatar><AvatarFallback>{initials(user.name)}</AvatarFallback></Avatar>",
    "<Avatar><AvatarFallback identity={user.id}>{label}</AvatarFallback></Avatar>",
    "<Avatar><AvatarFallback>MC</AvatarFallback></Avatar>",
  ])("reports %s", (jsx) => {
    expect(check(jsx)).toHaveLength(1);
  });

  it("knows the part by another name", () => {
    const imports = 'import { AvatarFallback as Initials } from "@/components/ui/avatar";\n';
    expect(check("<Initials>{label}</Initials>", imports)).toHaveLength(1);
  });

  it("leaves avatars from elsewhere alone", () => {
    const imports = 'import { AvatarFallback } from "../email-avatar";\n';
    expect(check("<AvatarFallback>MC</AvatarFallback>", imports)).toEqual([]);
  });
});
