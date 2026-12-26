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
"use client";

import { useState, type ReactNode } from "react";
import { fn } from "storybook/test";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";

import type { ConnectedService, ServiceConnection } from "./service-connection";

export function serviceFixture(name: string, detail: string): ConnectedService {
  return {
    name,
    detail,
    logo: (
      <Avatar size="sm">
        <AvatarFallback>{name.slice(0, 1)}</AvatarFallback>
      </Avatar>
    ),
  };
}

export const notConnectedFixture: ServiceConnection = {
  isLoading: false,
  isError: false,
  isConnected: false,
  needsReauthorization: false,
  apiKeyLast4: null,
};
export const connectedFixture: ServiceConnection = {
  ...notConnectedFixture,
  isConnected: true,
  apiKeyLast4: "wxyz",
};
export const needsReconnectFixture: ServiceConnection = {
  ...notConnectedFixture,
  needsReauthorization: true,
};
export const loadingFixture: ServiceConnection = { ...notConnectedFixture, isLoading: true };
export const loadFailedFixture: ServiceConnection = { ...notConnectedFixture, isError: true };

export const connectionActionsFixture = {
  canManage: true,
  expanded: false,
  onExpandedChange: fn(),
  onDisconnect: fn(async () => {}),
};

/** Lets a story open and close its row. */
export function ExpandableStory({
  children,
}: {
  children: (state: {
    expanded: boolean;
    onExpandedChange: (expanded: boolean) => void;
  }) => ReactNode;
}) {
  const [expanded, onExpandedChange] = useState(false);
  return children({ expanded, onExpandedChange });
}
