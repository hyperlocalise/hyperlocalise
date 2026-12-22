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
import { createContext, useContext } from "react";

/**
 * The document of the popout window a subtree renders into, or null in the main window.
 * Base UI portals attach to the main window's `document.body` by default, so menus,
 * tooltips and dialogs opened from a popout would otherwise show up in the main window.
 */
export const PopoutDocumentContext = createContext<Document | null>(null);

// Base UI already nests its portals inside the nearest modal portal.
export const ModalPortalContext = createContext(false);

/** Where portals should attach: the popout's body inside a popout, else the default. */
export function usePopoutPortalContainer(): HTMLElement | undefined {
  const document = useContext(PopoutDocumentContext);
  const insideModal = useContext(ModalPortalContext);
  return insideModal ? undefined : document?.body;
}

/**
 * Where ui-sdk popups should render. They show in place by default, so they would inherit the
 * parent's styles, such as the opacity of a hover-only toolbar. A modal still needs them in
 * place: it makes everything outside itself inert.
 */
export function useTopLayerContainer(): HTMLElement | undefined {
  const popoutDocument = useContext(PopoutDocumentContext);
  const insideModal = useContext(ModalPortalContext);
  if (insideModal || typeof document === "undefined") return undefined;
  return (popoutDocument ?? document).body;
}
