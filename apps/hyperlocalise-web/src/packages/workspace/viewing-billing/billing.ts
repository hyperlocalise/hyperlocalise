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
/** The AI credit of one billing cycle, in US dollars. */
export type AiCredit = {
  usage: number;
  granted: number;
  remaining: number;
  unlimited: boolean;
  /**
   * The usage over the credit since it last reset, zero while there is credit left. Some of it may be
   * on an invoice already. Null when AI work stops once the credit is used up.
   */
  overage: number | null;
  /** Share of the allowance used, 0 to 100, or null when there is no fixed allowance. */
  percent: number | null;
  tone: "default" | "warning" | "critical";
  resetAt: number | null;
};

/** How much of something a plan includes, such as seats. */
export type PlanLimit = {
  id: string;
  label: string;
  usage: number;
  granted: number;
  unlimited: boolean;
  /** Only the limit is known, so the page doesn't say how much is used. */
  isUsageUnknown: boolean;
};

export type Invoice = {
  id: string;
  createdAt: number;
  total: number;
  currency: string;
  status: string;
  hostedInvoiceUrl?: string | null;
};

/** The plan of a workspace. Times are in milliseconds. */
export type BillingPlan = {
  /** Null without a plan, also for the name. */
  id: string | null;
  name: string | null;
  isActive: boolean;
  /** It comes with a contract, so people contact us to change or end it. */
  hasContract: boolean;
  isScheduledForCancel: boolean;
  /** When it renews or ends, in the person's language. */
  renewalLabel: string | null;
  cycleStart: number | null;
  cycleEnd: number | null;
  aiCredit: AiCredit | null;
  limits: readonly PlanLimit[];
  invoices: readonly Invoice[];
};

export type PlanOffer = {
  id: string;
  name: string;
  description?: string | null;
  /** It comes with a contract, so people contact us in place of choosing it. */
  isSalesLed?: boolean;
};
