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
import type { Page } from "playwright";

import { connectedAgentsMessages as messages } from "@/packages/workspace/connecting-agents/connected-agents.messages";

import { organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import { waitForDone } from "./done-mark";
import type { EmulatorIdentity } from "./emulator-identity";
import { uiText } from "./ui-text";

/** Opens account settings, where the signed-in person sees their own MCP agents. */
export async function openConnectedAgents(page: Page, identity: EmulatorIdentity) {
  await openPage(
    page,
    organizationPath(identity.organizationSlug, "/settings/account"),
    "page-settings-account",
  );
}

/** The row of an agent in the list. */
export function connectedAgent(page: Page, name: string) {
  return page
    .getByRole("list", { name: uiText(messages.title) })
    .getByRole("listitem")
    .filter({ hasText: name });
}

/** Disconnects an agent from its row, and waits until the page says it is done. */
export async function disconnectAgent(page: Page, name: string) {
  const disconnect = uiText(messages.disconnectNamed, { name });
  await connectedAgent(page, name).getByRole("button", { name: disconnect }).click();
  await page
    .getByRole("alertdialog", { name: uiText(messages.confirmTitle, { name }) })
    .getByRole("button", { name: disconnect })
    .click();
  await waitForDone(page, messages.disconnected);
}
