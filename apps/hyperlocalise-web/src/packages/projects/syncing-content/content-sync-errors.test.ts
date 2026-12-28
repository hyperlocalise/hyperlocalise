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

import { contentSyncRunError } from "./content-sync-errors";
import { projectContentSyncPanelMessages as messages } from "./content-sync-panel.messages";

const intl = createIntl({ locale: "en", onError: () => {} });
const errorMessage = "The GitLab connection this sync uses was removed in Integrations.";

describe("contentSyncRunError", () => {
  it("gives the reason a GitLab run stored for a connection problem", () => {
    const run = { errorCode: "content_sync_connection_required", errorMessage };
    expect(contentSyncRunError({ ...run, provider: "gitlab" }, intl)).toBe(errorMessage);
    expect(contentSyncRunError({ ...run, provider: "github" }, intl)).toBe(
      messages.errorRepositoryNotEnabled.defaultMessage,
    );
  });

  it("puts a known code into our own words", () => {
    const run = { provider: "notion", errorCode: "content_sync_service_needs_reconnect" };
    expect(contentSyncRunError({ ...run, errorMessage }, intl)).toBe(
      messages.errorServiceNeedsReconnect.defaultMessage,
    );
  });

  it("gives no reason when none is known", () => {
    const run = { provider: "gitlab", errorCode: "content_sync_connection_required" };
    expect(contentSyncRunError(run, intl)).toBeNull();
    expect(contentSyncRunError({}, intl)).toBeNull();
  });
});
