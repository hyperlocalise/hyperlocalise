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

export const testVisitorDialogMessages = defineMessages({
  testVisitor: {
    defaultMessage: "Test visitor",
    id: "ZFmPDeA6Bj",
    description: "Button that opens the visitor check",
  },
  testTitle: {
    defaultMessage: "Test a visitor",
    id: "CJI4doVCNV",
    description: "Dialog title",
  },
  testBody: {
    defaultMessage:
      "See what one visitor would get, using the saved settings. Nothing is recorded.",
    id: "p+Ay2mUbMS",
    description: "Dialog hint",
  },
  visitorIdLabel: {
    defaultMessage: "Visitor ID",
    id: "VmBeMun2Fs",
    description: "Field label",
  },
  visitorIdHint: {
    defaultMessage: "The ID your site sends. The same ID always gets the same version.",
    id: "xrlcXOevgY",
    description: "Field hint",
  },
  visitorLocaleLabel: {
    defaultMessage: "App language",
    id: "d+H0g1edO0",
    description: "Field label",
  },
  visitorLocaleHint: {
    defaultMessage: "Optional, for example fr-FR.",
    id: "H3WoITk7B7",
    description: "Field hint",
  },
  visitorDetailsLabel: {
    defaultMessage: "Visitor details",
    id: "OXSbqp1AWM",
    description: "Heading above the visitor's attributes",
  },
  visitorDetailName: {
    defaultMessage: "Detail name",
    id: "4TJ4rD1h8K",
    description: "Accessible name of an attribute name field",
  },
  visitorDetailValue: {
    defaultMessage: "Value of {name}",
    id: "3RQpgY/b/O",
    description: "Accessible name of an attribute value field",
  },
  addDetail: {
    defaultMessage: "Add detail",
    id: "HlCJgs4eOz",
    description: "Button that adds an attribute",
  },
  removeDetail: {
    defaultMessage: "Remove {name}",
    id: "3OoeQuCLtx",
    description: "Accessible name of the button that removes an attribute",
  },
  runTest: {
    defaultMessage: "Check",
    id: "guu6zhBrCX",
    description: "Button that runs the visitor check",
  },
  resultMatched: {
    defaultMessage: "Gets {variant}",
    id: "rLeiUQHWgM",
    description: "Result: the visitor gets this version",
  },
  resultWouldMatch: {
    defaultMessage: "Would get {variant}",
    id: "zV1r9npYbh",
    description: "Result while the experiment is not running",
  },
  resultOutsideAudience: {
    defaultMessage: "Outside the audience",
    id: "YSv/dzIaaU",
    description: "Result",
  },
  resultOutsideAudienceBody: {
    defaultMessage: "This visitor does not match the audience rules, so the flags stay off.",
    id: "58D/eKXiAx",
    description: "Result text",
  },
  resultOutsideTraffic: {
    defaultMessage: "Not in the test",
    id: "woA2AERYJJ",
    description: "Result",
  },
  resultOutsideTrafficBody: {
    defaultMessage:
      "This visitor is outside the share of visitors in the test, so the flags stay off.",
    id: "kTe8CJBX7F",
    description: "Result text",
  },
  deliveryDraft: {
    defaultMessage: "The experiment is a draft, so nobody gets it yet.",
    id: "wOvHwx1mTS",
    description: "Why the visitor gets nothing yet",
  },
  deliveryScheduled: {
    defaultMessage: "The experiment has not started, so nobody gets it yet.",
    id: "CWo+QI2Yvw",
    description: "Why the visitor gets nothing yet",
  },
  deliveryEnded: {
    defaultMessage: "The experiment has ended, so nobody gets it now.",
    id: "ttfaz95bXO",
    description: "Why the visitor gets nothing any more",
  },
  deliveryArchived: {
    defaultMessage: "The experiment is archived, so nobody gets it.",
    id: "twrMoRH1rJ",
    description: "Why the visitor gets nothing any more",
  },
  answeredBy: {
    defaultMessage: "{experiment} answers this flag instead.",
    id: "3shEDdfXd8",
    description: "Shown when another experiment decides this flag",
  },
  packServed: {
    defaultMessage: "Gets {distribution}, release {sequence, number}, in {locale}.",
    id: "R3oqPe0qKF",
    description: "Result for the linked content",
  },
  packServedNoLocale: {
    defaultMessage: "Gets {distribution}, release {sequence, number}.",
    id: "eK/dW/M8Qh",
    description: "Result for the linked content when no language was entered",
  },
  packLocaleMissing: {
    defaultMessage: "{distribution} has no {locale}, so the app shows its built-in text.",
    id: "0us05IaDHr",
    description: "Result for the linked content",
  },
  packFallbackUnpublished: {
    defaultMessage: "{distribution} has no release, so the app shows its built-in text.",
    id: "IeDnv8kecN",
    description: "Result for the linked content",
  },
  packFallbackRevoked: {
    defaultMessage: "{distribution} is revoked, so the app shows its built-in text.",
    id: "YzPuaMvFmc",
    description: "Result for the linked content",
  },
  packFlagOff: {
    defaultMessage: "No flag is on for this visitor, so the app never asks for {distribution}.",
    id: "29SDq10nFC",
    description: "Result for the linked content",
  },
  packLocation: {
    defaultMessage: "Served from {url}. Set this address in your app.",
    id: "7dcvMCu/dD",
    description: "Where the content is loaded from when it is not the hosted location",
  },
  visitorIdRequired: {
    defaultMessage: "Enter a visitor ID.",
    id: "fUexTy7JDQ",
    description: "Error when an experiment is tested without a visitor ID",
  },
});
