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
import type { MessageDescriptor } from "react-intl";

import type { UxAuditDevice, UxAuditPage } from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";

/** The name of each kind of page. */
export const PAGE_NAMES: Record<UxAuditPage, MessageDescriptor> = {
  home: messages.pageHome,
  pricing: messages.pagePricing,
  product: messages.pageProduct,
  sign_up: messages.pageSignUp,
  checkout: messages.pageCheckout,
  payment: messages.pagePayment,
  help: messages.pageHelp,
  other: messages.pageOther,
};

/** What a visit is doing now, as whole sentences, because languages order the words differently. */
export const CHECKING: Record<UxAuditPage, Record<UxAuditDevice, MessageDescriptor>> = {
  home: { phone: messages.checkingHomeOnPhone, desktop: messages.checkingHomeOnDesktop },
  pricing: { phone: messages.checkingPricingOnPhone, desktop: messages.checkingPricingOnDesktop },
  product: { phone: messages.checkingProductOnPhone, desktop: messages.checkingProductOnDesktop },
  sign_up: { phone: messages.checkingSignUpOnPhone, desktop: messages.checkingSignUpOnDesktop },
  checkout: {
    phone: messages.checkingCheckoutOnPhone,
    desktop: messages.checkingCheckoutOnDesktop,
  },
  payment: { phone: messages.checkingPaymentOnPhone, desktop: messages.checkingPaymentOnDesktop },
  help: { phone: messages.checkingHelpOnPhone, desktop: messages.checkingHelpOnDesktop },
  other: { phone: messages.checkingOtherOnPhone, desktop: messages.checkingOtherOnDesktop },
};

export const OPENING: Record<UxAuditDevice, MessageDescriptor> = {
  phone: messages.openingSiteOnPhone,
  desktop: messages.openingSiteOnDesktop,
};
