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
import { expect, it } from "vite-plus/test";

import { replySubject } from "./reply-subject";

it.each([
  ["Checkout strings", "Re: Checkout strings"],
  ["Re: Checkout strings", "Re: Checkout strings"],
  ["RE: Checkout strings", "RE: Checkout strings"],
  ["Regional strings", "Re: Regional strings"],
])("answers %j with %j", (subject, reply) => {
  expect(replySubject(subject)).toBe(reply);
});
