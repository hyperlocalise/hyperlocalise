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

const messagesOf = (jsx: string) => lint("icon-size", `export const Row = () => ${jsx};`);

describe("hyperlocalise/icon-size", () => {
  it.each([
    '<Row><TagIcon className="size-3.5 text-primary" /><Text size="xsmall">{tag}</Text></Row>',
    '<Row><TagIcon className="size-4" /></Row>',
    '<TagIcon className="size-icon" />',
    "<TagIcon size={20} />",
    '<Row><TagIcon className={cn("size-4", isOpen && "rotate-90")} /></Row>',
    "<Button><PlusIcon /></Button>",
    "<Button>{isOpen ? <MinusIcon /> : <PlusIcon />}</Button>",
    '<Row className="[&_svg]:size-4" />',
    '<AvatarFallback><UnicornIcon className="size-[70%]" /></AvatarFallback>',
    // Not icons, or icons with named sizes.
    '<Box className="size-3" />',
    '<FileKindIcon size="small" path={path} />',
    // The icon stands in the tile, not in the button.
    '<Button><IconTile><TagIcon className="size-4" /></IconTile></Button>',
  ])("allows %s", (jsx) => {
    expect(messagesOf(jsx)).toEqual([]);
  });

  it.each([
    '<TagIcon className="size-3" />',
    '<TagIcon className="size-[18px]" />',
    '<TagIcon className={cn("size-4.5", className)} />',
    "<TagIcon size={18} />",
    '<TagIcon className={isSmall ? "size-3" : "size-4"} />',
    '<Row className="[&_svg]:size-3" />',
    "<Row className=\"[&_svg:not([class*='size-'])]:size-4.5\" />",
  ])("reports the size of %s", (jsx) => {
    expect(messagesOf(jsx)).toHaveLength(1);
  });

  it.each([
    '<Button><PlusIcon className="size-4" /></Button>',
    '<Button>{isOpen ? <MinusIcon /> : <PlusIcon className="size-4" />}</Button>',
    '<DropdownMenuItem><TrashIcon className="size-4" />{label}</DropdownMenuItem>',
    "<TooltipTrigger render={<Button />}><TrashIcon size={16} /></TooltipTrigger>",
  ])("reports a size that the control sets in %s", (jsx) => {
    expect(messagesOf(jsx)).toHaveLength(1);
  });
});
