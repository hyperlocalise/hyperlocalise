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
"use client";

import { useEffect, useEffectEvent, useRef } from "react";

import { SignInWindowBlocked } from "@/packages/integrations/connecting-marketing-tools/sign-in-window-blocked";

const WIDTH = 520;
const HEIGHT = 720;
const CLOSED_POLL_MS = 800;
const CONNECTED_MESSAGE = "hyperlocalise-pipes-connected";

function openWindow(provider: string, url: string): Window {
  const left = Math.round(window.screenX + (window.outerWidth - WIDTH) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - HEIGHT) / 2);
  const popup = window.open(
    url,
    `hyperlocalise-${provider}-oauth`,
    `popup=yes,width=${WIDTH},height=${HEIGHT},left=${left},top=${top},screenX=${left},screenY=${top},scrollbars=yes,resizable=yes`,
  );
  if (!popup) {
    throw new SignInWindowBlocked();
  }
  try {
    popup.moveTo(left, top);
  } catch {
    // A cross-origin authorize page rejects moveTo. left and top are already in the feature string.
  }
  return popup;
}

function isConnectedMessage(data: unknown, provider: string) {
  return (
    typeof data === "object" &&
    data !== null &&
    "type" in data &&
    data.type === CONNECTED_MESSAGE &&
    "provider" in data &&
    data.provider === provider
  );
}

/**
 * Signs in to a product in a small window. When that window comes back to this page, it tells the
 * page that opened it and closes.
 */
export function useSignInWindow(provider: string, onReturn: () => void) {
  const windowRef = useRef<Window | null>(null);
  const returned = useEffectEvent(onReturn);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin === window.location.origin && isConnectedMessage(event.data, provider)) {
        returned();
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [provider]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (windowRef.current?.closed) {
        windowRef.current = null;
        returned();
      }
    }, CLOSED_POLL_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("pipesCallback") !== provider) {
      return;
    }
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({ type: CONNECTED_MESSAGE, provider }, window.location.origin);
    }
    window.close();
  }, [provider]);

  /**
   * Call it directly in the click handler: after a request, the browser counts the window as a
   * pop-up. Rejects with `SignInWindowBlocked`, or with what `getUrl` rejects with.
   */
  return async function signIn(getUrl: () => Promise<string>) {
    windowRef.current = openWindow(provider, "about:blank");
    let url: string;
    try {
      url = await getUrl();
    } catch (error) {
      windowRef.current?.close();
      windowRef.current = null;
      throw error;
    }
    const popup = windowRef.current;
    if (popup && !popup.closed) {
      popup.location.href = url;
    } else {
      windowRef.current = openWindow(provider, url);
    }
  };
}
