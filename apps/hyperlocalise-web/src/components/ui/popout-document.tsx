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
import {
  createContext,
  type Ref,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
} from "react";

/**
 * The document of the popout window a subtree renders into, or null in the main window.
 * Base UI portals attach to the main window's `document.body` by default, so menus,
 * tooltips and dialogs opened from a popout would otherwise show up in the main window.
 */
export const PopoutDocumentContext = createContext<Document | null>(null);

/** Whether a subtree is inside an open modal. */
export const ModalPortalContext = createContext(false);

/** Where portals should attach: the popout's body inside a popout, else the default. */
export function usePopoutPortalContainer(): HTMLElement | undefined {
  const document = useContext(PopoutDocumentContext);
  const insideModal = useContext(ModalPortalContext);
  return insideModal ? undefined : document?.body;
}

const subscribeToNothing = () => () => {};

/** False on the server and while the page hydrates, so both render the same HTML. */
export function useHydrated() {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}

/** The panel of the open modal around a subtree. Null outside a modal, and until it mounts. */
export const ModalPanelContext = createContext<HTMLElement | null>(null);

/** Tracks a modal's panel for `ModalPanelContext`, and passes the element on to `ref`. */
export function useModalPanel(ref: Ref<HTMLElement> | undefined) {
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const panelRef = useCallback(
    (element: HTMLElement | null) => {
      setPanel(element);
      const cleanup = typeof ref === "function" ? ref(element) : undefined;
      if (ref && typeof ref === "object") ref.current = element;
      return () => {
        setPanel(null);
        if (cleanup) cleanup();
        else if (typeof ref === "function") ref(null);
        else if (ref) ref.current = null;
      };
    },
    [ref],
  );
  return [panel, panelRef] as const;
}

/**
 * Where ui-sdk popups should render. They show in place by default, so they would inherit the
 * parent's styles, such as the opacity of a hover-only toolbar, and their fields would belong to
 * a form around the trigger. A modal makes everything outside itself inert, so there they render
 * at the end of its panel.
 */
export function useTopLayerContainer(): HTMLElement | undefined {
  const popoutDocument = useContext(PopoutDocumentContext);
  const insideModal = useContext(ModalPortalContext);
  const modalPanel = useContext(ModalPanelContext);
  if (insideModal) return modalPanel ?? undefined;
  if (typeof document === "undefined") return undefined;
  return (popoutDocument ?? document).body;
}
