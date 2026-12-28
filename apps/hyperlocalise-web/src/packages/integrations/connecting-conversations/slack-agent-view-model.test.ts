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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { getSlackAgentViewModel, type SlackAgentState } from "./slack-agent-view-model";

const intl = createIntl({ locale: "en", messages: {} });

function createSlackAgent(overrides: Partial<SlackAgentState> = {}): SlackAgentState {
  return {
    enabled: true,
    teamId: "T123",
    teamName: "Launch Team",
    ...overrides,
  };
}

describe("getSlackAgentViewModel", () => {
  it("shows a connected and enabled Slack workspace", () => {
    const viewModel = getSlackAgentViewModel(createSlackAgent(), intl);

    expect(viewModel).toEqual({
      connected: true,
      enabled: true,
      badgeLabel: "Connected",
      statusTitle: "Turned on",
      statusDescription: "Installed on Launch Team",
      primaryActionLabel: "Reconnect Slack",
      toggleDisabled: false,
    });
  });

  it("keeps connected workspaces manageable when disabled", () => {
    const viewModel = getSlackAgentViewModel(createSlackAgent({ enabled: false }), intl);

    expect(viewModel.connected).toBe(true);
    expect(viewModel.enabled).toBe(false);
    expect(viewModel.statusTitle).toBe("Turned off");
    expect(viewModel.primaryActionLabel).toBe("Reconnect Slack");
    expect(viewModel.toggleDisabled).toBe(false);
  });

  it("requires OAuth connection before enabling Slack", () => {
    const viewModel = getSlackAgentViewModel(
      {
        enabled: true,
        teamId: null,
        teamName: null,
      },
      intl,
    );

    expect(viewModel.connected).toBe(false);
    expect(viewModel.enabled).toBe(false);
    expect(viewModel.badgeLabel).toBe("Available");
    expect(viewModel.statusTitle).toBe("Not connected");
    expect(viewModel.statusDescription).toBe(
      "Connect a Slack workspace to let Hyperlocalise respond when tagged in channels or messaged in DMs.",
    );
    expect(viewModel.primaryActionLabel).toBe("Connect Slack");
    expect(viewModel.toggleDisabled).toBe(true);
  });
});
