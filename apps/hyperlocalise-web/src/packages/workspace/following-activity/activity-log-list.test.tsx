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

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { type ActivityLogLinks, ActivityLogList, type ActivityLogItem } from "./activity-log-list";

function renderWithIntl(ui: ReactElement) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );
}

function apiKeyActivity(): ActivityLogItem {
  return {
    actor: {
      credentialId: "key-1",
      credentialName: "CLI deploy",
      displayName: "Ada Lovelace",
      keyPrefix: "hl_abc12",
      kind: "api_key",
      userId: "user-1",
    },
    createdAt: "2026-09-04T09:00:00.000Z",
    eventType: "file_uploaded",
    id: "activity-1",
    payload: {
      fileName: "en.json",
      projectId: "project-1",
      sourcePath: "locales/en.json",
    },
    target: {
      displayName: "en.json",
      href: "/org/acme/projects/project-1/files",
      id: "project-1:locales/en.json",
      kind: "file",
    },
  };
}

const links: ActivityLogLinks = {
  renderTarget: (href, props) => <a href={href} {...props} />,
  renderJob: ({ projectId, jobId }, props) => (
    <a href={`/org/acme/projects/${projectId}/jobs/${jobId}`} {...props} />
  ),
  renderApiKeys: (props) => <a href="/org/acme/settings/api-keys" {...props} />,
};

describe("ActivityLogList", () => {
  it("shows an event of a newer server, which it has no words for", () => {
    const eventType = "job_moved_to_the_moon" as ActivityLogItem["eventType"];
    renderWithIntl(
      <ActivityLogList
        activityLogs={[{ ...apiKeyActivity(), eventType }]}
        now={new Date("2026-09-04T10:00:00.000Z").getTime()}
        links={links}
      />,
    );

    expect(screen.getByText(/Ada Lovelace/)).toBeTruthy();
    expect(screen.getByText(/made a change/)).toBeTruthy();
  });

  it("shows a job whose translations were undone", () => {
    renderWithIntl(
      <ActivityLogList
        activityLogs={[
          {
            ...apiKeyActivity(),
            eventType: "translations_reverted",
            payload: { projectId: "project-1", jobId: "job-1", restoredCount: 3 },
          },
        ]}
        now={new Date("2026-09-04T10:00:00.000Z").getTime()}
        links={links}
      />,
    );

    expect(screen.getByRole("listitem")).toHaveTextContent("Ada Lovelace");
  });

  it("shows the user, API key, and expandable audit details", async () => {
    const onActorFilter = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(
      <ActivityLogList
        activityLogs={[apiKeyActivity()]}
        now={new Date("2026-09-04T10:00:00.000Z").getTime()}
        onActorFilter={onActorFilter}
        links={links}
      />,
    );

    expect(screen.getByText(/uploaded a file/)).toBeInTheDocument();
    expect(screen.getByText(/via CLI deploy \(hl_abc12\)/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "en.json" })).toHaveAttribute(
      "href",
      "/org/acme/projects/project-1/files",
    );
    expect(screen.queryByText("api_key")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open API keys" })).toHaveAttribute(
      "href",
      "/org/acme/settings/api-keys",
    );

    await user.click(screen.getByRole("button", { name: "Show activity by Ada Lovelace" }));
    expect(onActorFilter).toHaveBeenCalledWith("user:user-1");

    await user.click(screen.getByRole("button", { name: /Show activity from CLI deploy$/ }));
    expect(onActorFilter).toHaveBeenCalledWith("api_key:key-1");

    await user.click(screen.getByRole("button", { name: "Show details" }));
    expect(screen.getByText("key-1")).toBeInTheDocument();
    expect(screen.getByText("user-1")).toBeInTheDocument();
    expect(screen.getByText("file_uploaded")).toBeInTheDocument();
    expect(screen.getByText("sourcePath").closest("div")).toHaveTextContent("locales/en.json");
  });

  it("says when AI was switched off or on, and for what", () => {
    const change = (
      id: string,
      eventType: "workspace_updated" | "team_updated" | "project_settings_changed",
      aiDisabled: boolean,
    ): ActivityLogItem => ({
      ...apiKeyActivity(),
      id,
      eventType,
      payload: { aiDisabled, changedFields: ["aiDisabled"] },
    });
    renderWithIntl(
      <ActivityLogList
        activityLogs={[
          change("activity-1", "workspace_updated", true),
          change("activity-2", "team_updated", true),
          change("activity-3", "project_settings_changed", false),
        ]}
        links={links}
      />,
    );

    expect(screen.getByText(/switched AI off for the workspace/)).toBeInTheDocument();
    expect(screen.getByText(/switched AI off for a team/)).toBeInTheDocument();
    expect(screen.getByText(/switched AI on for a project/)).toBeInTheDocument();
  });

  it("shows when it happened in the chosen language, time zone and clock", async () => {
    render(
      <IntlProvider
        locale="es-ES-u-hc-h23"
        messages={{}}
        onError={() => {}}
        timeZone="Pacific/Pago_Pago"
      >
        <ActivityLogList
          activityLogs={[apiKeyActivity()]}
          now={new Date("2026-09-04T10:00:00.000Z").getTime()}
          links={links}
        />
      </IntlProvider>,
    );

    await userEvent.hover(screen.getByText("22:00"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "jueves, 3 de sept de 2026, 22:00Pago Pago (GMT-11)",
    );
  });

  it("filters user-kind actors by user id", async () => {
    const onActorFilter = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(
      <ActivityLogList
        activityLogs={[
          {
            ...apiKeyActivity(),
            actor: {
              credentialId: null,
              displayName: "Ada Lovelace",
              kind: "user",
              userId: "user-1",
            },
          },
        ]}
        now={new Date("2026-09-04T10:00:00.000Z").getTime()}
        onActorFilter={onActorFilter}
        links={links}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Show activity by Ada Lovelace" }));
    expect(onActorFilter).toHaveBeenCalledWith("user:user-1");
  });

  it("names the person who left a workspace once", () => {
    renderWithIntl(
      <ActivityLogList
        activityLogs={[
          {
            ...apiKeyActivity(),
            eventType: "member_left",
            id: "activity-2",
            payload: { memberUserId: "user-1", membershipId: "membership-1" },
            target: {
              ...apiKeyActivity().target,
              displayName: "Ada Lovelace",
              id: "membership-1",
              kind: "membership",
            },
          },
        ]}
        now={new Date("2026-09-04T10:00:00.000Z").getTime()}
        links={links}
      />,
    );

    const row = screen.getByText(/left the workspace/).closest("li");
    expect(row?.textContent?.match(/Ada Lovelace/g)).toHaveLength(1);
  });

  it("names the model and job for a translation an agent added", () => {
    renderWithIntl(
      <ActivityLogList
        activityLogs={[
          {
            actor: { credentialId: null, displayName: "Agent", kind: "agent", userId: null },
            createdAt: "2026-09-04T09:00:00.000Z",
            eventType: "string_segment_translation_updated",
            id: "activity-3",
            payload: {
              change: "added",
              jobId: "job-1",
              modelId: "anthropic/claude-sonnet-4-5",
              projectId: "project-1",
              sourcePath: "locales/en.json",
              targetLocale: "fr-FR",
            },
            target: {
              displayName: "en.json",
              href: "/org/acme/projects/project-1/files/content-editor?sourcePath=locales%2Fen.json",
              id: "key-1",
              kind: "string_segment",
            },
          },
        ]}
        now={new Date("2026-09-04T10:00:00.000Z").getTime()}
        links={links}
      />,
    );

    expect(screen.getByText(/added a translation/)).toBeInTheDocument();
    expect(screen.getByText("French (France)")).toBeInTheDocument();
    expect(screen.getByText("Model: Claude Sonnet 4.5")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open job" })).toHaveAttribute(
      "href",
      "/org/acme/projects/project-1/jobs/job-1",
    );
    expect(screen.queryByText("agent")).not.toBeInTheDocument();
  });
});
