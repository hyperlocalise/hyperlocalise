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
import { apiClient } from "@/lib/api-client-instance";

import { createChatRunApi } from "./chat-run-api";
import type { ChatDockStore } from "./store/chat-dock-store";
import { ChatStreamController } from "./store/chat-stream-controller";

/** One per workspace, so the dock and the inbox follow the same replies. */
const controllers = new Map<string, ChatStreamController>();

export function getChatStreamController(organizationSlug: string, store: ChatDockStore) {
  const existing = controllers.get(organizationSlug);
  if (existing) {
    if (existing.isBoundToStore(store)) {
      return existing;
    }
    // Remounts / test isolation can pass a fresh store for the same slug. Never return a
    // controller still wired to the previous store — dispose and recreate instead.
    console.warn(
      `getChatStreamController("${organizationSlug}"): replacing controller bound to a different ChatDockStore`,
    );
    disposeChatStreamController(organizationSlug);
  }

  const controller = new ChatStreamController({
    store,
    runApi: createChatRunApi(apiClient, organizationSlug),
  });
  controllers.set(organizationSlug, controller);
  return controller;
}

export function disposeChatStreamController(organizationSlug: string) {
  const controller = controllers.get(organizationSlug);
  if (!controller) {
    return;
  }

  controller.stopAll();
  controllers.delete(organizationSlug);
}
