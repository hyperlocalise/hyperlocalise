"use client";

"use client";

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
import type { ComponentProps } from "react";
import { observer } from "mobx-react-lite";

import { ContentEditorTmSearchBody } from "@/packages/content-editor/reusing-translations/tm-search";

import { useOptionalCatWorkspace } from "./content-editor-workspace-context";

/** The memory search box, which also runs the searches the workspace asks for with a shortcut. */
export const ContentEditorWorkspaceTmSearch = observer(function ContentEditorWorkspaceTmSearch(
  props: Omit<ComponentProps<typeof ContentEditorTmSearchBody>, "request" | "onRequestHandled">,
) {
  const ui = useOptionalCatWorkspace()?.ui;
  const request = ui?.tmSearchRequest;
  return (
    <ContentEditorTmSearchBody
      {...props}
      request={
        props.panel !== "glossary" && request && request.nonce > ui.tmSearchHandledNonce
          ? request
          : null
      }
      onRequestHandled={ui ? (nonce) => ui.markTmSearchRequestHandled(nonce) : undefined}
    />
  );
});
