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
import { renderToStaticMarkup } from "react-dom/server";
import { IntlProvider } from "react-intl";
import { expect, test } from "vite-plus/test";

import { WorkspaceListHeader } from "./workspace-list-header";

test("renders the selected view and supplied actions", () => {
  const html = renderToStaticMarkup(
    <IntlProvider locale="en">
      <WorkspaceListHeader
        title="Translation memories"
        views={[
          { value: "all", label: "All memories" },
          { value: "native", label: "Workspace" },
        ]}
        selectedView="native"
        onViewChange={() => {}}
        search={{ value: "", onChange: () => {} }}
        actions={<button>Create translation memory</button>}
      />
    </IntlProvider>,
  );
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain("Workspace");
  expect(html).toContain("Create translation memory");
  expect(html).toContain('aria-label="Search"');
});
