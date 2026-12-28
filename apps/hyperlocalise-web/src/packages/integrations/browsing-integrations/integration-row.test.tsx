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
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import type { ConnectionStateName } from "./connection-state";
import { CollapsibleIntegrationRow } from "./integration-row";

function renderRow({
  isConnected,
  userIsAdmin,
  state,
}: {
  isConnected: boolean;
  userIsAdmin: boolean;
  state?: ConnectionStateName;
}) {
  function Harness() {
    const [expanded, setExpanded] = useState(false);

    return (
      <CollapsibleIntegrationRow
        name="Intercom"
        description="Customer support"
        icon={<span>icon</span>}
        isConnected={isConnected}
        state={state}
        userIsAdmin={userIsAdmin}
        expanded={expanded}
        onExpandedChange={setExpanded}
      >
        <p>Support workspace</p>
        <button type="button" disabled={!userIsAdmin}>
          Add connection
        </button>
      </CollapsibleIntegrationRow>
    );
  }

  return render(
    <IntlProvider locale="en" messages={{}}>
      <Harness />
    </IntlProvider>,
  );
}

describe("CollapsibleIntegrationRow", () => {
  it("lets read-only users expand connected details without mutation controls", () => {
    renderRow({ isConnected: true, userIsAdmin: false });

    expect(screen.queryByRole("button", { name: "Manage" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View only" }));

    expect(screen.getByText("Support workspace")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add connection" })).toBeDisabled();
  });

  it("keeps disconnected rows collapsed for read-only users", () => {
    renderRow({ isConnected: false, userIsAdmin: false });

    expect(screen.getByText("Admins can connect")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View only" })).not.toBeInTheDocument();
    expect(screen.queryByText("Support workspace")).not.toBeInTheDocument();
  });

  it("lets admins expand a connected row to manage it", () => {
    renderRow({ isConnected: true, userIsAdmin: true });

    fireEvent.click(screen.getByRole("button", { name: "Manage" }));

    expect(screen.getByText("Support workspace")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add connection" })).toBeEnabled();
  });

  it("says that a connected service is connected, and says nothing on one nobody connected", () => {
    const { unmount } = renderRow({ isConnected: true, userIsAdmin: true });
    expect(screen.getByText("Connected")).toBeVisible();
    unmount();

    renderRow({ isConnected: false, userIsAdmin: true });
    expect(screen.queryByText("Connected")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect" })).toBeInTheDocument();
  });

  it("offers Reconnect, not Connect, once the service refuses the key", () => {
    renderRow({ isConnected: false, userIsAdmin: true, state: "key-refused" });

    expect(screen.getByText("Key refused")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Connect" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    expect(screen.getByRole("button", { name: "Add connection" })).toBeEnabled();
  });

  it("sends people who can't reconnect a service to an admin", () => {
    renderRow({ isConnected: false, userIsAdmin: false, state: "sign-in-expired" });

    expect(screen.getByText("Sign-in expired")).toBeVisible();
    expect(screen.getByText("Ask an admin to reconnect")).toBeVisible();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
