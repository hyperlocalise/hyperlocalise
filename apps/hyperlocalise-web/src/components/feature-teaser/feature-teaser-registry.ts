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
import { defineMessages, type MessageDescriptor } from "react-intl";

export type FeatureTeaserId = "automations" | "guideline" | "reports";

export type FeatureTeaserConfig = {
  pageTitle: MessageDescriptor;
  earlyAccessTitle: MessageDescriptor;
  earlyAccessDescription: MessageDescriptor;
  benefits: readonly MessageDescriptor[];
};

export const featureTeaserMessages = defineMessages({
  previewBadge: {
    defaultMessage: "Preview",
    id: "slYILV02yb",
    description: "Badge shown on feature teaser pages and gated navigation items",
  },
  requestDemo: {
    defaultMessage: "Request a demo",
    id: "oKauJvNSsW",
    description: "Primary call to action on feature teaser pages",
  },
  contactSupport: {
    defaultMessage: "Contact us",
    id: "RcUVixjzZV",
    description: "Secondary call to action on feature teaser pages",
  },
  contactSubjectAutomations: {
    defaultMessage: "Demo request: Automations",
    id: "++6KcoXi6F",
    description: "Email subject for automations feature teaser contact link",
  },
  contactSubjectGuideline: {
    defaultMessage: "Demo request: Guideline",
    id: "BHmWNCONbs",
    description: "Email subject for guideline feature teaser contact link",
  },
  contactSubjectReports: {
    defaultMessage: "Demo request: Reports",
    id: "QRlf1XEwRc",
    description: "Email subject for Reports feature teaser contact link",
  },

  automationsTitle: {
    defaultMessage: "Automations",
    id: "uQuuO1WuxO",
    description: "Feature teaser page title for automations",
  },
  automationsEarlyAccessTitle: {
    defaultMessage: "Ship to more markets without growing the team",
    id: "PG2jivJB3X",
    description: "Feature teaser early access title for automations",
  },
  automationsEarlyAccessDescription: {
    defaultMessage:
      "Automations handles repetitive steps between content, review, and release so your team can focus on quality. Available in early access. Book a demo to see it on your stack.",
    id: "j0WZLPTpqA",
    description: "Feature teaser early access description for automations",
  },
  automationsBenefit0: {
    defaultMessage: "Cut hours lost to manual review and delivery handoffs",
    id: "+je2CrABfF",
    description: "Feature teaser benefit for automations",
  },
  automationsBenefit1: {
    defaultMessage: "Release on schedule, even as language count grows",
    id: "JNKhRaSusp",
    description: "Feature teaser benefit for automations",
  },
  automationsBenefit2: {
    defaultMessage: "Scale output without scaling headcount",
    id: "7DcMnrFZgv",
    description: "Feature teaser benefit for automations",
  },

  guidelineTitle: {
    defaultMessage: "Guideline",
    id: "UQT1fdMFbW",
    description: "Feature teaser page title for guideline",
  },
  guidelineEarlyAccessTitle: {
    defaultMessage: "One playbook for global growth in every market",
    id: "ESsYtK4MNy",
    description: "Feature teaser early access title for guideline",
  },
  guidelineEarlyAccessDescription: {
    defaultMessage:
      "Guideline stores style, market, and compliance rules in one place for teams and AI. Available in early access. Book a demo to see it in action.",
    id: "nY6L1mpX2I",
    description: "Feature teaser early access description for guideline",
  },
  guidelineBenefit0: {
    defaultMessage: "Launch campaigns that fit each market from day one",
    id: "yHuJniMEb/",
    description: "Feature teaser benefit for guideline",
  },
  guidelineBenefit1: {
    defaultMessage: "New regions ramp up faster with shared GTM playbooks",
    id: "66l3idHXx9",
    description: "Feature teaser benefit for guideline",
  },
  guidelineBenefit2: {
    defaultMessage: "Decisions compound as teams learn what works in each market",
    id: "plDoLEcfb7",
    description: "Feature teaser benefit for guideline",
  },

  reportsTitle: {
    defaultMessage: "Reports",
    id: "b/0QCcEDip",
    description: "Feature teaser page title for reports",
  },
  reportsEarlyAccessTitle: {
    defaultMessage: "Know what translation is costing before the invoice arrives",
    id: "3iwjDXakJS",
    description: "Feature teaser early access title for reports",
  },
  reportsEarlyAccessDescription: {
    defaultMessage:
      "Reports rolls word counts, time, and vendor rates into one workspace view. Available in early access. Book a demo to see it on your volume.",
    id: "0/uc5H+XGR",
    description: "Feature teaser early access description for reports",
  },
  reportsBenefit0: {
    defaultMessage: "Track words, time, and cost by project and language",
    id: "TUvpqzViYn",
    description: "Feature teaser benefit for reports",
  },
  reportsBenefit1: {
    defaultMessage: "Set rates and budgets before work overruns",
    id: "T+CONpD3t0",
    description: "Feature teaser benefit for reports",
  },
  reportsBenefit2: {
    defaultMessage: "Export the numbers finance and vendors already ask for",
    id: "B3BorgouDo",
    description: "Feature teaser benefit for reports",
  },
});

export const featureTeaserRegistry: Record<FeatureTeaserId, FeatureTeaserConfig> = {
  automations: {
    pageTitle: featureTeaserMessages.automationsTitle,
    earlyAccessTitle: featureTeaserMessages.automationsEarlyAccessTitle,
    earlyAccessDescription: featureTeaserMessages.automationsEarlyAccessDescription,
    benefits: [
      featureTeaserMessages.automationsBenefit0,
      featureTeaserMessages.automationsBenefit1,
      featureTeaserMessages.automationsBenefit2,
    ],
  },
  guideline: {
    pageTitle: featureTeaserMessages.guidelineTitle,
    earlyAccessTitle: featureTeaserMessages.guidelineEarlyAccessTitle,
    earlyAccessDescription: featureTeaserMessages.guidelineEarlyAccessDescription,
    benefits: [
      featureTeaserMessages.guidelineBenefit0,
      featureTeaserMessages.guidelineBenefit1,
      featureTeaserMessages.guidelineBenefit2,
    ],
  },
  reports: {
    pageTitle: featureTeaserMessages.reportsTitle,
    earlyAccessTitle: featureTeaserMessages.reportsEarlyAccessTitle,
    earlyAccessDescription: featureTeaserMessages.reportsEarlyAccessDescription,
    benefits: [
      featureTeaserMessages.reportsBenefit0,
      featureTeaserMessages.reportsBenefit1,
      featureTeaserMessages.reportsBenefit2,
    ],
  },
};

export const featureTeaserContactSubjects: Record<FeatureTeaserId, MessageDescriptor> = {
  automations: featureTeaserMessages.contactSubjectAutomations,
  guideline: featureTeaserMessages.contactSubjectGuideline,
  reports: featureTeaserMessages.contactSubjectReports,
};
