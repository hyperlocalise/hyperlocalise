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
import type { ReactElement } from "react";

/** Where apps read the live release, with every file of it. */
export type AppIntegration = {
  /** The URL in front of the hash. */
  baseUrl: string;
  /** Served by the Hyperlocalise CDN, not by the workspace's own storage. */
  hosted: boolean;
  publicHash: string;
  manifestUrl: string;
  sequence: number;
  /** The live manifest's `timestamp`. */
  timestamp: number;
  format: "json" | "android-xml" | "ios-strings";
  locales: { locale: string; files: { path: string; url: string }[] }[];
};

export type AccessStatus =
  | "ok"
  | "denied"
  | "not_found"
  | "http_error"
  /** No answer: a wrong address, a timeout, or a refused connection. */
  | "unreachable"
  /** The manifest answers, but it is not the live release's. */
  | "outdated";

/** How reading one address went. */
export type AccessResult = {
  url: string;
  status: AccessStatus;
  /** Whether a web app on another origin may read the response. */
  allowsBrowsers: boolean;
};

/** Links to other pages, which the buttons take over. */
export type IntegrationLinks = {
  hyperlabKeys: ReactElement;
  hyperlabFlags: ReactElement;
  /** The settings of the storage that serves the files. */
  storage: ReactElement;
};
