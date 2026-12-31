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
import { defineMessages } from "react-intl";

export const billingSettingsContentMessages = defineMessages({
  pageDescription: {
    defaultMessage: "Manage workspace usage, your plan, and invoices.",
    id: "122V9TyV9T",
    description: "Description under the Billing page heading",
  },
  aiCreditThisCycle: {
    defaultMessage: "AI credit this cycle",
    id: "ABS1NN4Z68",
    description: "Title of the billing card for AI credit used in the current billing cycle",
  },
  aiCreditIncluded: {
    defaultMessage: "of {granted} included",
    id: "8fjrrGQQ91",
    description:
      "After the AI credit used this cycle; granted is the money amount the plan includes",
  },
  aiCreditUnlimited: {
    defaultMessage: "Unlimited AI credit on this plan",
    id: "t9Xcw7SsVG",
    description: "Billing card note when the plan has no fixed AI credit allowance",
  },
  aiCreditNoAllowance: {
    defaultMessage:
      "This workspace has no AI credit allowance yet. Choose a plan to use AI features.",
    id: "XKK8/x2opR",
    description: "Billing card text when the workspace has no AI credit balance",
  },
  currentPlanLabel: {
    defaultMessage: "Current plan",
    id: "w5XPqWiuET",
    description: "Label above the workspace's plan name on the billing page",
  },
  viewPlans: {
    defaultMessage: "View plans",
    id: "cVQL8pbXAB",
    description: "Button that scrolls the billing page to the available plans",
  },
  aiCreditByFeature: {
    defaultMessage: "AI credit by feature",
    id: "0XCjnygzBR",
    description: "Title of the billing card that splits this cycle's AI credit by product area",
  },
  aiCreditByFeatureDescription: {
    defaultMessage: "Share of this cycle’s recorded credit usage",
    id: "97GSopEFLy",
    description: "Description under the AI credit by feature title",
  },
  viewAiUsage: {
    defaultMessage: "View AI usage",
    id: "Ahn72+Tcyj",
    description: "Link from billing to the AI usage report",
  },
  aiCreditByFeatureEmpty: {
    defaultMessage: "No AI credit used yet this cycle.",
    id: "r4jEqbej6x",
    description: "AI credit by feature card when nothing was used this cycle",
  },
  aiCreditByFeatureUnavailable: {
    defaultMessage: "AI usage details aren’t available right now.",
    id: "ok/61Vauu6",
    description: "AI credit by feature card when the usage report could not be loaded",
  },
  workspaceLimits: {
    defaultMessage: "Workspace limits",
    id: "L6Fu1yPDWm",
    description: "Title of the billing card listing seats, projects and other plan limits",
  },
  invoicesTitle: {
    defaultMessage: "Invoices",
    id: "rOS1fYYxAb",
    description: "Title of the billing card listing recent invoices",
  },
  viewAllInvoices: {
    defaultMessage: "View all invoices",
    id: "oC4ubEJTb3",
    description: "Button that opens the billing portal to see every invoice",
  },
  noInvoices: {
    defaultMessage: "No invoices yet.",
    id: "WHW/P7wjp4",
    description: "Invoices card text when the workspace has no invoices",
  },
  invoicePaid: {
    defaultMessage: "Paid",
    id: "+0dkIJyxFQ",
    description: "Invoice status: paid",
  },
  invoiceOpen: {
    defaultMessage: "Due",
    id: "2c4fTE7V/i",
    description: "Invoice status: issued and not yet paid",
  },
  pageTitle: {
    defaultMessage: "Billing",
    id: "8toT7pGxD3",
    description: "Billing settings page heading",
  },
  billingUnavailableTitle: {
    defaultMessage: "Billing unavailable",
    id: "1V7FgCulzl",
    description: "Title when Autumn billing is not configured",
  },
  billingUnavailableDescription: {
    defaultMessage:
      "Autumn is not configured in this environment. Add a sandbox AUTUMN_API_KEY to turn on billing for this workspace.",
    id: "+g8MYo7DSv",
    description: "Explanation when Autumn billing is not configured",
  },
  resourceUsageLoadFailed: {
    defaultMessage: "Couldn't load the workspace resource usage",
    id: "7+ZCnVUgIg",
    description: "Error when the workspace resource usage request fails",
  },
  billingReadForbidden: {
    defaultMessage: "You do not have permission to view billing for this workspace.",
    id: "HljRytS7qm",
    description: "Error when the user cannot read billing",
  },
  billingWriteForbidden: {
    defaultMessage: "Only workspace admins can change plans or open the billing portal.",
    id: "7+3fNQzUpN",
    description: "Error when the user cannot change billing",
  },
  billingCustomerUnavailable: {
    defaultMessage: "Billing is not available for this workspace.",
    id: "aXy7jDdqhj",
    description: "Error when the billing customer is unavailable",
  },
  billingUnauthorized: {
    defaultMessage: "Sign in again to manage billing.",
    id: "tJ4ESqRDu1",
    description: "Error when the billing session is unauthorized",
  },
  billingRequestFailed: {
    defaultMessage: "Billing request failed. Try again in a moment.",
    id: "kJE4wAhywD",
    description: "Generic fallback error for billing requests",
  },
  loadingTitle: {
    defaultMessage: "Loading billing",
    id: "1+xLWJmFpS",
    description: "Title while billing data is loading",
  },
  loadErrorTitle: {
    defaultMessage: "Couldn't load billing",
    id: "/K2ejMXay2",
    description: "Title when billing data fails to load",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "9J0I8HNSJA",
    description: "Button to retry loading billing data",
  },
  subscriptionTitle: {
    defaultMessage: "Subscription",
    id: "1c7WoNl9cJ",
    description: "Subscription card title on billing settings",
  },
  subscriptionCancelingDescription: {
    defaultMessage: "Your subscription stays active until the current billing period ends.",
    id: "2ZTMHJN+0R",
    description: "Subscription card description when cancellation is scheduled",
  },
  subscriptionActiveDescription: {
    defaultMessage: "Cancel at period end if you need to leave.",
    id: "LW8iVMYvaG",
    description: "Hint under the current plan when a subscription is active",
  },
  contractDescription: {
    defaultMessage: "Contact us to change or end your contract.",
    id: "DJ07bU1Gw+",
    description: "Hint under the current plan when it comes with a contract",
  },
  renewsDate: {
    defaultMessage: "Renews {date}",
    id: "61ETFYprI6",
    description: "Current plan renewal date on billing settings",
  },
  accessUntilDate: {
    defaultMessage: "Access until {date}",
    id: "Gy9Swg1os7",
    description: "Current plan access end date when cancellation is scheduled",
  },
  subscriptionEmptyDescription: {
    defaultMessage: "Choose a plan below to start a subscription for this workspace.",
    id: "oJ52cXcJDI",
    description: "Subscription card description when there is no active subscription",
  },
  statusCanceling: {
    defaultMessage: "Canceling",
    id: "CoMFZXPg5S",
    description: "Badge when the subscription is scheduled to cancel",
  },
  statusActive: {
    defaultMessage: "Active",
    id: "pexFxGun/R",
    description: "Badge when the subscription is active",
  },
  restoringSubscription: {
    defaultMessage: "Restoring…",
    id: "H+WlOu68oG",
    description: "Button label while restoring a canceled subscription",
  },
  restoreSubscription: {
    defaultMessage: "Restore subscription",
    id: "LX+MrzNv6y",
    description: "Button to restore a subscription scheduled for cancellation",
  },
  schedulingCancel: {
    defaultMessage: "Scheduling…",
    id: "49YaqKVm8d",
    description: "Button label while scheduling subscription cancellation",
  },
  cancelAtPeriodEnd: {
    defaultMessage: "Cancel at period end",
    id: "y5nRcvmxtw",
    description: "Button to cancel the subscription at the end of the billing period",
  },
  billingPortalTitle: {
    defaultMessage: "Billing portal",
    id: "zZcXdUF4UF",
    description: "Billing portal card title",
  },
  billingPortalDescription: {
    defaultMessage:
      "Update payment methods, review invoices, and manage subscription billing details.",
    id: "BCYAAWW4I+",
    description: "Billing portal card description",
  },
  openingPortal: {
    defaultMessage: "Opening…",
    id: "1vAzKUeJ7n",
    description: "Button label while opening the billing portal",
  },
  manageBilling: {
    defaultMessage: "Manage billing",
    id: "RMhxTkKsf0",
    description: "Button to open the external billing portal",
  },
  planUsageTitle: {
    defaultMessage: "Plan usage",
    id: "/HYQsZiVvN",
    description: "Plan usage card title on billing settings",
  },
  planUsageDescription: {
    defaultMessage:
      "AI credit usage resets each billing cycle. Seats, projects, automations, and integrations are workspace limits.",
    id: "FewX0sf1is",
    description: "Plan usage card description on billing settings",
  },
  resetsOn: {
    defaultMessage: "Resets {date}",
    id: "b5I27EcBHD",
    description: "Usage row showing the next reset date for a billing feature",
  },
  usageUnavailable: {
    defaultMessage: "Usage unavailable",
    id: "YsqTULzKIY",
    description: "Shown when workspace resource usage cannot be loaded",
  },
  unlimited: {
    defaultMessage: "Unlimited",
    id: "07pTu6Ro98",
    description: "Shown when a billing feature has unlimited usage",
  },
  usageUsed: {
    defaultMessage: "{usage} / {granted}",
    id: "fEvE7sN4RY",
    description: "Usage row showing consumed versus granted amount",
  },
  usageRemaining: {
    defaultMessage: "{remaining} remaining",
    id: "o6mkuN62Fv",
    description: "Usage row showing remaining allowance",
  },
  aiCreditOverage: {
    defaultMessage: "{amount} over your credit",
    id: "fGEiDDtr2o",
    description:
      "Billing card for AI credit, on a contract that allows more usage than its credit. amount is the money amount used over the credit since it last reset",
  },
  aiCreditOverageAllowed: {
    defaultMessage:
      "AI work goes on when your credit is used up, up to any limit in your contract. What you use over it is added to your invoices, so past invoices may include some of it already.",
    id: "/LqfEuCN8Y",
    description:
      "Note on the billing card for AI credit, on a contract that allows more usage than its credit",
  },
  planLimit: {
    defaultMessage: "Plan limit {granted}",
    id: "RfwcN1CxQQ",
    description: "Usage row showing the plan limit when live usage is unavailable",
  },
  availablePlansTitle: {
    defaultMessage: "Available plans",
    id: "2L6MEhuN0z",
    description: "Available plans card title on billing settings",
  },
  availablePlansDescription: {
    defaultMessage:
      "Plans are configured in Autumn. Pricing changes there do not require app migrations.",
    id: "ZyQCAdf77o",
    description: "Available plans card description on billing settings",
  },
  planDescriptionFallback: {
    defaultMessage: "Workspace subscription plan",
    id: "BrXfVaiNs0",
    description: "Fallback description when an Autumn plan has no description",
  },
  currentPlan: {
    defaultMessage: "Current",
    id: "ERuqzW99ts",
    description: "Badge for the workspace’s current subscription plan",
  },
  startingPlan: {
    defaultMessage: "Starting…",
    id: "vlONVU+qS/",
    description: "Button label while attaching a subscription plan",
  },
  selectPlan: {
    defaultMessage: "Select",
    id: "i7dxDvInjb",
    description: "Button to select and attach a subscription plan",
  },
  contactSales: {
    defaultMessage: "Contact us",
    id: "XkRgm/hWYh",
    description: "Link beside a plan that needs a contract, in place of the button to select it",
  },
  noPlansConfigured: {
    defaultMessage: "No plans are configured in Autumn yet.",
    id: "TcPLZlmUn0",
    description: "Empty state when Autumn has no plans configured",
  },
  noActivePlanTitle: {
    defaultMessage: "No active plan",
    id: "XA1/TEs2Rt",
    description: "Title when the workspace has no active subscription",
  },
  featureAiCredit: {
    defaultMessage: "AI Credit",
    id: "EGVRBepZ6Q",
    description: "Label for the AI credit usage feature on billing settings",
  },
  featureTranslationJobs: {
    defaultMessage: "Translation jobs",
    id: "MUU0MB1WKf",
    description: "Label for the translation jobs usage feature on billing settings",
  },
  featureAgentRuns: {
    defaultMessage: "Agent runs",
    id: "mjUEUJkwz+",
    description: "Label for the agent runs usage feature on billing settings",
  },
  featureSeats: {
    defaultMessage: "Seats",
    id: "3dfZO0kB4v",
    description: "Label for the seats usage feature on billing settings",
  },
  featureProjects: {
    defaultMessage: "Projects",
    id: "5Y40FWbqCY",
    description: "Label for the projects usage feature on billing settings",
  },
  featureAutomations: {
    defaultMessage: "Automations",
    id: "rWC4imiuAY",
    description: "Label for the automations usage feature on billing settings",
  },
  featureIntegrations: {
    defaultMessage: "Integrations",
    id: "74QTrAm8Mn",
    description: "Label for the integrations usage feature on billing settings",
  },
  attachFailed: {
    defaultMessage: "Couldn't start the plan",
    id: "NlnXAoTxLa",
    description: "Title of the message shown under a plan when choosing it fails",
  },
  cancelFailed: {
    defaultMessage: "Couldn't cancel the subscription",
    id: "DcZFyFSjzI",
    description:
      "Title of the message shown when canceling the subscription at the end of the period fails",
  },
  restoreFailed: {
    defaultMessage: "Couldn't restore the subscription",
    id: "KreYjP6ebh",
    description: "Title of the message shown when undoing a scheduled cancellation fails",
  },
  portalFailed: {
    defaultMessage: "Couldn't open billing",
    id: "+EvJh27MGp",
    description:
      "Title of the message shown when the page for managing billing and invoices does not open",
  },
  viewOnly: {
    defaultMessage: "Ask a workspace admin to change the plan or the payment details.",
    id: "X114E+ikuV",
    description:
      "Follows 'View only.' under the title of the billing page, for people who can't manage billing",
  },
});
