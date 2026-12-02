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
import { type ReactNode, useEffect, useState } from "react";
import { FormattedMessage } from "react-intl";

import {
  CANVA_OAUTH_CONSENT_POPUP_PARAM,
  CANVA_OAUTH_CONSENT_WINDOW_NAME,
  openCenteredOAuthWindow,
} from "@/lib/oauth/open-centered-oauth-window";

import { canvaOauthConsentMessages } from "./canva-oauth-consent.messages";

const POPUP_WIDTH = 520;
const POPUP_HEIGHT = 720;

type ConsentSurface = "booting" | "host" | "popup";

function isConsentPopupSurface() {
  if (window.opener && !window.opener.closed) {
    return true;
  }
  if (window.name === CANVA_OAUTH_CONSENT_WINDOW_NAME) {
    return true;
  }
  return new URLSearchParams(window.location.search).has(CANVA_OAUTH_CONSENT_POPUP_PARAM);
}

export function CanvaOauthConsentPopupShell({ children }: { children: ReactNode }) {
  const [surface, setSurface] = useState<ConsentSurface>("booting");

  useEffect(() => {
    if (isConsentPopupSurface()) {
      setSurface("popup");
      return;
    }

    const popupUrl = new URL(window.location.href);
    popupUrl.searchParams.set(CANVA_OAUTH_CONSENT_POPUP_PARAM, "1");
    const popup = openCenteredOAuthWindow(
      popupUrl.toString(),
      CANVA_OAUTH_CONSENT_WINDOW_NAME,
      POPUP_WIDTH,
      POPUP_HEIGHT,
    );
    setSurface(popup ? "host" : "popup");
  }, []);

  if (surface === "booting") {
    return (
      <div className="flex min-h-dvh items-center justify-center px-4 py-6">
        <p className="text-sm text-muted-foreground">
          <FormattedMessage {...canvaOauthConsentMessages.openingPopup} />
        </p>
      </div>
    );
  }

  if (surface === "host") {
    return (
      <div className="flex min-h-dvh items-center justify-center px-4 py-6">
        <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 text-center shadow-sm">
          <h1 className="text-xl font-semibold tracking-tight">
            <FormattedMessage {...canvaOauthConsentMessages.popupHostTitle} />
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            <FormattedMessage {...canvaOauthConsentMessages.popupHostDescription} />
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
