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
import type { StringScreenshot } from "./string-screenshot-thumbnail";

/** A checkout page, drawn inline so that stories need no server. */
const checkoutPage = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" font-family="sans-serif"><rect width="1200" height="800" fill="#f8fafc"/><rect width="1200" height="72" fill="#0f172a"/><circle cx="60" cy="36" r="14" fill="#38bdf8"/><rect x="960" y="26" width="80" height="20" rx="6" fill="#334155"/><rect x="1064" y="26" width="96" height="20" rx="6" fill="#334155"/><text x="120" y="170" font-size="44" font-weight="700" fill="#0f172a">Check your order</text><rect x="120" y="220" width="560" height="400" rx="16" fill="#fff" stroke="#e2e8f0"/><text x="160" y="280" font-size="26" font-weight="600" fill="#0f172a">Where should we send it?</text><rect x="160" y="310" width="480" height="56" rx="10" fill="#f1f5f9"/><rect x="160" y="386" width="480" height="56" rx="10" fill="#f1f5f9"/><rect x="160" y="462" width="230" height="56" rx="10" fill="#f1f5f9"/><rect x="410" y="462" width="230" height="56" rx="10" fill="#f1f5f9"/><rect x="740" y="220" width="340" height="400" rx="16" fill="#fff" stroke="#e2e8f0"/><rect x="772" y="260" width="96" height="96" rx="12" fill="#fde68a"/><rect x="888" y="276" width="150" height="16" rx="6" fill="#cbd5e1"/><rect x="888" y="306" width="90" height="16" rx="6" fill="#e2e8f0"/><rect x="772" y="516" width="276" height="64" rx="12" fill="#2563eb"/><text x="910" y="557" font-size="26" font-weight="600" fill="#fff" text-anchor="middle">Pay $48.00</text></svg>',
)}`;

const onCheckout = (rest: Partial<StringScreenshot>): StringScreenshot => ({
  id: "checkout",
  name: "Checkout, before paying",
  imageUrl: checkoutPage,
  marker: null,
  count: 1,
  ...rest,
});

/** Strings at three places of one page, and one with no known place. */
export const stringScreenshotsFixture = {
  title: onCheckout({ marker: { left: 9.4, top: 16, width: 32, height: 7.2 } }),
  pay: onCheckout({ marker: { left: 64.3, top: 64.5, width: 23, height: 8 }, count: 3 }),
  address: onCheckout({ marker: { left: 12.8, top: 31.2, width: 27.5, height: 5.2 } }),
  somewhere: onCheckout({}),
};
