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

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { InboxPageStore } from "../store/inbox-page-store";
import {
  conversationsFixture,
  currentUserFixture,
  issueNotificationsFixture,
} from "./inbox.fixture";
import { InboxList } from "./inbox-list";
import type { InboxListFilters } from "./inbox-list-filters";

function renderInboxList() {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <div className="h-[32rem] w-full max-w-sm">
        <InboxList
          conversations={conversationsFixture}
          currentUser={currentUserFixture}
          itemHref={(item) => `/inbox/${item.kind}/${item.id}`}
          hasMoreNotifications={false}
          isError={false}
          isLoading={false}
          isLoadingMoreNotifications={false}
          notifications={issueNotificationsFixture}
          onLoadMoreNotifications={vi.fn()}
          onMarkAllRead={vi.fn()}
          onSelectItem={vi.fn()}
          selection={{ kind: "conversation", id: conversationsFixture[0]!.id }}
          unreadNotificationCount={2}
        />
      </div>
    </IntlProvider>,
  );
}

async function chooseFilter(user: UserEvent, field: string, value: string) {
  await user.click(screen.getAllByRole("button", { name: /^Filter( \d+)?$/ })[0]!);
  await user.click(await screen.findByRole("menuitem", { name: new RegExp(`^${field}`) }));
  await user.click(await screen.findByRole("menuitemradio", { name: value }));
  await user.keyboard("{Escape}{Escape}");
}

describe("InboxList filters", () => {
  it("filters unread notifications and hides conversations", async () => {
    const user = userEvent.setup();
    renderInboxList();

    expect(screen.getByText("Translate homepage hero copy")).toBeInTheDocument();
    // An unread mention waits for its reader, so it is in the other view.
    expect(screen.queryByText("Checkout CTA tone feels off")).not.toBeInTheDocument();

    const unreadItem = screen.getByRole("link", { name: /Otto Klein assigned you/i });
    const readItem = screen.getByRole("link", { name: /Glossary term mismatch/i });
    expect(unreadItem).toHaveAttribute("data-unread", "true");
    // Unread rows get a leading bar and a button to mark them read; only the selected row gets a filled background.
    expect(unreadItem.className).toMatch(/(?:^|\s)before:bg-primary-solid(?:\s|$)/);
    expect(unreadItem).toHaveAccessibleName(/Unread/);
    expect(screen.getAllByRole("button", { name: "Mark as read" })).toHaveLength(1);
    expect(readItem).not.toHaveAttribute("data-unread");
    expect(readItem.className).not.toMatch(/(?:^|\s)before:bg-primary-solid(?:\s|$)/);
    expect(readItem).not.toHaveAccessibleName(/Unread/);

    await user.click(screen.getByRole("button", { name: "Unread" }));

    expect(screen.queryByText("Translate homepage hero copy")).not.toBeInTheDocument();
    expect(screen.queryByText("Glossary term mismatch")).not.toBeInTheDocument();
    expect(screen.getByText("Checkout CTA tone feels off")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /^Other/ }));
    expect(screen.getByText("Source string needs context")).toBeInTheDocument();
  });

  it("filters email conversations from the type menu", async () => {
    const user = userEvent.setup();
    renderInboxList();

    await chooseFilter(user, "Conversations", "Email");

    expect(screen.getByText("Email: Q3 release notes")).toBeInTheDocument();
    expect(screen.queryByText("Translate homepage hero copy")).not.toBeInTheDocument();
    expect(screen.queryByText("Checkout CTA tone feels off")).not.toBeInTheDocument();
  });

  it("shows a clearable empty state when filters match nothing", async () => {
    const user = userEvent.setup();
    renderInboxList();

    await user.click(screen.getByRole("button", { name: "Unread" }));
    await chooseFilter(user, "Conversations", "Email");

    expect(screen.getByText("No inbox items match these filters.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
    // The row of active filters has one too, which leaves the read state as it is.
    await user.click(screen.getAllByRole("button", { name: "Clear filters" }).at(-1)!);
    expect(screen.getByText("Translate homepage hero copy")).toBeInTheDocument();
  });

  it("keeps load more available when filters hide the loaded page", async () => {
    const user = userEvent.setup();
    const onLoadMoreNotifications = vi.fn();
    render(
      <IntlProvider locale="en" messages={{}}>
        <div className="h-[32rem] w-full max-w-sm">
          <InboxList
            conversations={[]}
            currentUser={currentUserFixture}
            itemHref={(item) => `/inbox/${item.kind}/${item.id}`}
            hasMoreNotifications
            isError={false}
            isLoading={false}
            isLoadingMoreNotifications={false}
            notifications={issueNotificationsFixture.filter((notification) => notification.readAt)}
            onLoadMoreNotifications={onLoadMoreNotifications}
            onMarkAllRead={vi.fn()}
            onSelectItem={vi.fn()}
            selection={null}
            unreadNotificationCount={2}
          />
        </div>
      </IntlProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Unread" }));

    expect(screen.getByText("No matching inbox items on this page.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load more" })).toBeInTheDocument();
    expect(onLoadMoreNotifications).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(onLoadMoreNotifications.mock.calls.length).toBeGreaterThan(1);
  });

  it("keeps filters in the inbox page store when controlled", async () => {
    const user = userEvent.setup();
    const store = new InboxPageStore("acme");
    const filters: InboxListFilters[] = [];

    function ControlledInboxList() {
      filters.push(store.filters);
      return (
        <InboxList
          conversations={conversationsFixture}
          currentUser={currentUserFixture}
          itemHref={(item) => `/inbox/${item.kind}/${item.id}`}
          filters={store.filters}
          hasMoreNotifications={false}
          isError={false}
          isLoading={false}
          isLoadingMoreNotifications={false}
          notifications={issueNotificationsFixture}
          onFiltersChange={(nextFilters) => store.setFilters(nextFilters)}
          onLoadMoreNotifications={vi.fn()}
          onMarkAllRead={vi.fn()}
          onSelectItem={vi.fn()}
          selection={{ kind: "conversation", id: conversationsFixture[0]!.id }}
          unreadNotificationCount={2}
        />
      );
    }

    const { rerender } = render(
      <IntlProvider locale="en" messages={{}}>
        <div className="h-[32rem] w-full max-w-sm">
          <ControlledInboxList />
        </div>
      </IntlProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Unread" }));
    expect(store.filters.read).toBe("unread");

    rerender(
      <IntlProvider locale="en" messages={{}}>
        <div className="h-[32rem] w-full max-w-sm">
          <ControlledInboxList />
        </div>
      </IntlProvider>,
    );

    expect(screen.queryByText("Translate homepage hero copy")).not.toBeInTheDocument();
    expect(screen.getByText("Checkout CTA tone feels off")).toBeInTheDocument();
    expect(filters.at(-1)).toEqual({ priority: "all", read: "unread", type: "all" });
  });

  it("does not select a notification on modified link clicks", () => {
    const onSelectItem = vi.fn();
    render(
      <IntlProvider locale="en" messages={{}}>
        <div className="h-[32rem] w-full max-w-sm">
          <InboxList
            conversations={[]}
            currentUser={currentUserFixture}
            hasMoreNotifications={false}
            isError={false}
            isLoading={false}
            isLoadingMoreNotifications={false}
            notifications={issueNotificationsFixture}
            itemHref={(item) => `/notifications/${item.id}`}
            onLoadMoreNotifications={vi.fn()}
            onSelectItem={onSelectItem}
            selection={null}
            unreadNotificationCount={0}
          />
        </div>
      </IntlProvider>,
    );

    fireEvent.click(screen.getByRole("link", { name: /Checkout CTA tone feels off/i }), {
      ctrlKey: true,
    });

    expect(onSelectItem).not.toHaveBeenCalled();
  });
});
