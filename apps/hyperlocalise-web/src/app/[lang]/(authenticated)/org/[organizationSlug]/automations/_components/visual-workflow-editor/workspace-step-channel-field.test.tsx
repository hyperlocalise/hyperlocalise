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
// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { WorkspaceStepChannelField } from "./workspace-step-channel-field";
import type { BoundPort } from "@/packages/workflows/using-earlier-steps/bound-field";

const apiMocks = vi.hoisted(() => ({ listChannels: vi.fn() }));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "visual-workflow-slack-channels": {
            $get: (...args: unknown[]) => apiMocks.listChannels(...args),
          },
        },
      },
    },
  },
}));

const CHANNELS = [
  { id: "C001", name: "general", isPrivate: false },
  { id: "C002", name: "localisation", isPrivate: false },
  { id: "G003", name: "loc-leads", isPrivate: true },
];

function channelsResponse(channels: typeof CHANNELS) {
  return { status: 200, json: async () => ({ channels }) };
}

const PORT: BoundPort = {
  id: "channelId",
  type: "string",
  required: true,
  fields: [],
  stepTitle: (nodeId) => nodeId,
};

function renderField(initial = "", port: BoundPort = PORT) {
  const onChange = vi.fn();
  function Harness() {
    const [value, setValue] = useState(initial);
    return (
      <WorkspaceStepChannelField
        id="vw-slack-channel"
        label="Slack channel ID"
        value={value}
        organizationSlug="acme"
        port={port}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <Harness />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return { onChange, user: userEvent.setup() };
}

describe("WorkspaceStepChannelField", () => {
  beforeEach(() => {
    apiMocks.listChannels.mockReset();
  });

  it("lists the workspace's channels by name and stores the one picked by its ID", async () => {
    apiMocks.listChannels.mockResolvedValue(channelsResponse(CHANNELS));
    const { onChange, user } = renderField();

    const picker = await screen.findByRole("combobox", { name: "Channel" });
    expect(picker).toHaveTextContent("Choose a channel");
    expect(apiMocks.listChannels).toHaveBeenCalledWith(
      { param: { organizationSlug: "acme" } },
      expect.anything(),
    );

    await user.click(picker);
    expect(await screen.findByRole("option", { name: /#general/ })).toBeInTheDocument();
    expect(picker).toHaveAttribute("aria-controls", screen.getByRole("listbox").id);
    expect(screen.getByRole("option", { name: /#loc-leads/ })).toContainElement(
      screen.getByLabelText("Private channel"),
    );

    await user.type(screen.getByPlaceholderText("Find a channel"), "localis");
    expect(screen.queryByRole("option", { name: /#general/ })).toBeNull();
    await user.click(screen.getByRole("option", { name: /#localisation/ }));

    expect(onChange).toHaveBeenLastCalledWith("C002");
    expect(screen.getByRole("combobox", { name: "Channel" })).toHaveTextContent("#localisation");
  });

  it("shows a stored channel by name", async () => {
    apiMocks.listChannels.mockResolvedValue(channelsResponse(CHANNELS));
    renderField("G003");

    expect(await screen.findByRole("combobox", { name: "Channel" })).toHaveTextContent(
      "#loc-leads",
    );
  });

  it("is the typed box when the channels cannot be listed", async () => {
    apiMocks.listChannels.mockResolvedValue({ status: 502, json: async () => ({}) });
    renderField("C999");

    await waitFor(() => expect(apiMocks.listChannels).toHaveBeenCalled());
    expect(screen.getByRole("textbox", { name: "Slack channel ID" })).toHaveTextContent("C999");
    expect(screen.queryByRole("combobox", { name: "Channel" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Choose from your Slack channels" })).toBeNull();
  });

  it("is the typed box when Slack gives no channels", async () => {
    apiMocks.listChannels.mockResolvedValueOnce(channelsResponse([]));
    renderField();
    await waitFor(() => expect(apiMocks.listChannels).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("textbox", { name: "Slack channel ID" })).toBeInTheDocument();
  });

  it("keeps a typed ID or a value from an earlier step typed, and can go back to the list", async () => {
    apiMocks.listChannels.mockResolvedValue(channelsResponse(CHANNELS));
    const { user } = renderField("{{ trigger.channel }}");

    const toList = await screen.findByRole("button", { name: "Choose from your Slack channels" });
    expect(screen.getByRole("textbox", { name: "Slack channel ID" })).toBeInTheDocument();

    await user.click(toList);
    expect(screen.getByRole("combobox", { name: "Channel" })).toHaveTextContent("Choose a channel");

    await user.click(
      screen.getByRole("button", { name: "Type a channel ID or use a value from an earlier step" }),
    );
    expect(screen.getByRole("textbox", { name: "Slack channel ID" })).toBeInTheDocument();
  });

  it("shows what feeds the setting when a wire does", async () => {
    apiMocks.listChannels.mockResolvedValue(channelsResponse(CHANNELS));
    renderField("", {
      ...PORT,
      source: { label: "Pick channel", detail: "id", removeLabel: "Disconnect" },
    });

    await waitFor(() => expect(apiMocks.listChannels).toHaveBeenCalled());
    expect(screen.getByText("Pick channel")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Channel" })).toBeNull();
  });
});
