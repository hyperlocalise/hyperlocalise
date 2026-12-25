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
/** `problem` needs a look, such as an identity provider that stopped answering. */
export type SignInItemStatus = "active" | "pending" | "problem";

export type SignInItem = { id: string; name: string; status: SignInItemStatus };

export type SignInSetup = {
  /** False when the plan doesn't include it. */
  available: boolean;
  domains: SignInItem[];
  singleSignOn: SignInItem[];
  userSync: SignInItem[];
};

/** The parts of the setup. Each opens its own setup page. */
export type SignInStep = "domains" | "single_sign_on" | "user_sync";
