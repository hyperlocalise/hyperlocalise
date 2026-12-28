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
import { useEffect, useRef, useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { render } from "@react-email/render";
import { expect, waitFor, within } from "storybook/test";

import {
  allTypesNotifications,
  assignedNotification,
  commentNotification,
  dailyNotifications,
  digestMultipleIssuesNotifications,
  digestSameIssueNotifications,
  emailStoryImagesUrl,
  emailStoryInboxUrl,
  emailStoryUnsubscribeUrl,
  newTaskNotification,
  queryAnsweredNotification,
} from "./issue-inbox-notifications-email.fixture";
import {
  IssueInboxNotificationsEmail,
  type IssueInboxNotificationsEmailProps,
} from "./issue-inbox-notifications-email";

type EmailStoryArgs = IssueInboxNotificationsEmailProps;

/**
 * Preview React Email output in an iframe so Storybook/Tailwind global CSS
 * cannot override the email's inline styles.
 */
function EmailHtmlPreview({ html }: { html: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(800);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) {
      return;
    }

    function resize() {
      const doc = iframe?.contentDocument;
      if (!doc?.body) {
        return;
      }
      const nextHeight = Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight, 600);
      setHeight(nextHeight + 24);
    }

    iframe.addEventListener("load", resize);
    resize();
    return () => iframe.removeEventListener("load", resize);
  }, [html]);

  return (
    <iframe
      ref={iframeRef}
      title="Issue inbox email preview"
      srcDoc={html}
      style={{
        display: "block",
        width: "100%",
        height,
        border: 0,
        backgroundColor: "#F7F7F7",
      }}
    />
  );
}

async function emailCanvas(canvasElement: HTMLElement) {
  const iframe = canvasElement.querySelector("iframe");
  await expect(iframe).toBeTruthy();
  await waitFor(async () => {
    await expect(iframe!.contentDocument?.body).toBeTruthy();
    await expect(iframe!.contentDocument!.body.innerHTML.length).toBeGreaterThan(0);
  });
  return within(iframe!.contentDocument!.body);
}

const meta = {
  title: "Emails/Issue Inbox Notifications",
  parameters: {
    layout: "fullscreen",
    // Keep Storybook chrome from forcing dark theme onto the email surface.
    themes: { themeOverride: "light" },
  },
  args: {
    imagesUrl: emailStoryImagesUrl,
    workspaceName: "Acme",
    now: new Date("2026-12-27T09:00:00Z"),
    inboxUrl: emailStoryInboxUrl,
    inboxLabel: "Open your Inbox",
    unsubscribeUrl: emailStoryUnsubscribeUrl,
    notifications: [commentNotification],
  } satisfies EmailStoryArgs,
  loaders: [
    async (context) => {
      const args = context.args as EmailStoryArgs;
      // Full HTML document — iframe needs <html>/<body>, not a fragment.
      const html = await render(<IssueInboxNotificationsEmail {...args} />);
      return { html };
    },
  ],
  render: (_args, { loaded }) => {
    const html = typeof loaded.html === "string" ? loaded.html : "";
    return <EmailHtmlPreview html={html} />;
  },
} satisfies Meta<EmailStoryArgs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SingleComment: Story = {
  args: {
    notifications: [commentNotification],
  },
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "TM - Enhance Messaging feature" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("hans commented")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Open the query" })).toBeInTheDocument();
    await expect(await canvas.findByText("Jules PR")).toBeInTheDocument();
  },
};

export const SingleAssigned: Story = {
  args: {
    notifications: [assignedNotification],
  },
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(canvas.getByText("hans assigned you this query")).toBeInTheDocument();
  },
};

/** What a vendor gets when someone answers their query. The link opens the string in their task. */
export const QueryAnswered: Story = {
  args: {
    inboxLabel: "Open My jobs",
    notifications: [queryAnsweredNotification],
  },
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(await canvas.findByRole("link", { name: "Read the answer" })).toBeInTheDocument();
    await expect(canvas.getByText("Mina Chen answered your query")).toBeInTheDocument();
  },
};

export const NewTask: Story = {
  args: { notifications: [newTaskNotification] },
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(await canvas.findByRole("row", { name: "Words 1,240" })).toBeInTheDocument();
    await expect(canvas.getByRole("row", { name: /^Due Tomorrow, Dec 28/ })).toBeInTheDocument();
    await expect(canvas.getByRole("row", { name: /^Language\s+French/ })).toBeVisible();
  },
};

/** The email of someone who gets one a day: what needs them comes first, the late job on top. */
export const Daily: Story = {
  args: { daily: true, notifications: dailyNotifications },
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "2 things need you, 1 is late" }),
    ).toBeInTheDocument();
    const links = canvas.getAllByRole("link").map((link) => link.textContent);
    await expect(links.slice(0, 3)).toEqual([
      "Translate the App Store text",
      "checkout.cta.pay_now",
      "Is “Save” a verb here, or the name of the plan?",
    ]);
  },
};

export const DigestSameIssue: Story = {
  args: {
    notifications: digestSameIssueNotifications,
  },
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "2 updates" })).toBeInTheDocument();
  },
};

export const DigestMultipleIssues: Story = {
  args: {
    notifications: digestMultipleIssuesNotifications,
  },
};

export const AllTypes: Story = {
  args: {
    notifications: allTypesNotifications,
  },
};
