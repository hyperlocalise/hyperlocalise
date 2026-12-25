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
import type { SignInSetup } from "./sign-in-setup";

export const emptySignInFixture: SignInSetup = {
  available: true,
  domains: [],
  singleSignOn: [],
  userSync: [],
};

export const signInFixture: SignInSetup = {
  available: true,
  domains: [
    { id: "dom_1", name: "acme.com", status: "active" },
    { id: "dom_2", name: "acme.co.jp", status: "pending" },
  ],
  singleSignOn: [{ id: "conn_1", name: "Acme Okta", status: "active" }],
  userSync: [{ id: "dir_1", name: "Acme people", status: "problem" }],
};
