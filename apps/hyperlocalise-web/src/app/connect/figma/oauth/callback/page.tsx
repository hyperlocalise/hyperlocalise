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
import { useEffect, useState } from "react";

import {
  FigmaOauthCallbackContent,
  type FigmaOauthCallbackState,
} from "./figma-oauth-callback-content";

/** Saves the sign-in response for the plugin to pick up, then shows the outcome. */
async function completeHandoff(search: string): Promise<FigmaOauthCallbackState> {
  const params = new URLSearchParams(search);
  const writeKey = params.get("state") ?? "";
  const code = params.get("code") ?? undefined;
  const error = params.get("error") ?? undefined;
  const errorDescription = params.get("error_description") ?? undefined;

  if (!writeKey) {
    return { kind: "missing" };
  }

  try {
    const response = await fetch("/api/oauth/figma/handoff/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ writeKey, code, error, errorDescription }),
    });
    if (!response.ok) {
      return { kind: "failed" };
    }
  } catch {
    return { kind: "failed" };
  }

  if (error === "access_denied") {
    return { kind: "denied" };
  }
  if (error) {
    return { kind: "failed", detail: errorDescription ?? error };
  }
  return code ? { kind: "connected" } : { kind: "missing" };
}

export default function FigmaOAuthCallbackPage() {
  const [state, setState] = useState<FigmaOauthCallbackState>({ kind: "pending" });

  useEffect(() => {
    let active = true;
    void completeHandoff(window.location.search).then((next) => {
      if (active) {
        setState(next);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return <FigmaOauthCallbackContent state={state} />;
}
