// @vitest-environment happy-dom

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

import { render, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { DocumentEditor } from "./document-editor";

describe("DocumentEditor", () => {
  it("does not report the text it loads as an edit when it writes that text another way", async () => {
    const onChange = vi.fn();
    const onInitialValue = vi.fn();
    render(
      <IntlProvider locale="en" messages={{}} onError={() => undefined}>
        <DocumentEditor
          value={"[fr-FR] Every bag is waterproof\n"}
          syntax="markdown"
          editable
          ariaLabel="Translated document"
          onChange={onChange}
          onInitialValue={onInitialValue}
        />
      </IntlProvider>,
    );

    await waitFor(() =>
      expect(onInitialValue).toHaveBeenCalledWith("\\[fr-FR\\] Every bag is waterproof"),
    );
    expect(onChange).not.toHaveBeenCalled();
  });
});
