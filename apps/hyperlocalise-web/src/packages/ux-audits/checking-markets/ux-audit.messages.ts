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

export const uxAuditMessages = defineMessages({
  startTitle: {
    defaultMessage: "Audit your site in every market",
    id: "AaYR60QOz2",
    description: "Title of the first screen of a UX audit, where people enter their website",
  },
  startDescription: {
    defaultMessage:
      "We visit your site from each country you choose, and show what gets in visitors' way.",
    id: "eCo6+CUuUk",
    description: "Text under the title of the first screen of a UX audit",
  },
  siteLabel: {
    defaultMessage: "Website",
    id: "2OB01O9hSv",
    description: "Label of the field for the website to audit",
  },
  sitePlaceholder: {
    defaultMessage: "example.com",
    id: "pOgtgcP0dB",
    description: "Example of a website in the field for the website to audit",
  },
  siteInvalid: {
    defaultMessage: "Enter a website, such as example.com.",
    id: "bWDmMableW",
    description: "Error under the website field of a UX audit",
  },
  marketsLabel: {
    defaultMessage: "Markets",
    id: "HkJqf+rEZC",
    description: "Label of the field for the countries to check in a UX audit",
  },
  addMarket: {
    defaultMessage: "Add a market",
    id: "VlqnUy7gyg",
    description: "Button after the chosen countries of a UX audit. It opens a list of countries",
  },
  searchCountries: {
    defaultMessage: "Search countries",
    id: "XkUGXjKZYn",
    description: "Placeholder and screen reader name of the search field in the list of countries",
  },
  suggestedMarkets: {
    defaultMessage: "Suggested",
    id: "ZfBEr83NQQ",
    description: "Heading over the countries that fit the website, in the list of countries",
  },
  allCountries: {
    defaultMessage: "All countries",
    id: "+IWm3BD47e",
    description: "Heading over the other countries in the list of countries",
  },
  marketsHelp: {
    defaultMessage: "{count, plural, one {Choose # market.} other {Choose up to # markets.}}",
    id: "uynFkdSDJU",
    description: "Help under the markets field of a UX audit",
  },
  suggestingMarkets: {
    defaultMessage: "Looking for the languages on your website",
    id: "DjSvhQ5maz",
    description: "Shown under the markets field while likely markets are found from the website",
  },
  marketsMissing: {
    defaultMessage: "Choose at least one market.",
    id: "ka0F0wa5l3",
    description: "Error under the markets field of a UX audit",
  },
  noMarketFound: {
    defaultMessage: "No market found",
    id: "telUc91XFT",
    description: "Shown in the list of countries when the search finds nothing",
  },
  removeMarket: {
    defaultMessage: "Remove {market}",
    id: "OZ6d7B7FuX",
    description: "Screen reader name of the button that removes a market from a UX audit",
  },
  checkoutTitle: {
    defaultMessage: "Check checkout, as a guest",
    id: "VBoI9/i5it",
    description: "Label of the switch that adds the checkout of a website to a UX audit",
  },
  checkoutDescription: {
    defaultMessage: "We never create accounts or pay.",
    id: "CaWTPaq5KJ",
    description: "Text under the switch that adds the checkout to a UX audit",
  },
  weeklyTitle: {
    defaultMessage: "Repeat every week",
    id: "KZzSk668ZZ",
    description: "Label of the switch that runs a UX audit every week",
  },
  weeklyDescription: {
    defaultMessage: "We tell you what's new after each audit.",
    id: "Kp1TyTvlTK",
    description: "Text under the switch that runs a UX audit every week",
  },
  runAudit: {
    defaultMessage: "Run audit",
    id: "K1c26O8XYF",
    description: "Button that starts a UX audit, or opens its first screen",
  },
  auditSize: {
    defaultMessage:
      "{count, plural, one {# page, on phone and desktop. Nothing to install.} other {Up to # pages, on phone and desktop. Nothing to install.}}",
    id: "pNYRZ1LE8d",
    description: "Note under the button that starts a UX audit",
  },
  startFailed: {
    defaultMessage: "Couldn't start the audit",
    id: "2I1RbUJf6T",
    description: "Shown when a UX audit could not be started",
  },
  runningDescription: {
    defaultMessage: "Audit running. You can leave this page. The report will be here.",
    id: "t67YBj+ZpL",
    description: "Text under the website's name while a UX audit runs",
  },
  partlyFinishedDescription: {
    defaultMessage:
      "Audit finished in {count} of {total}. Markets without a complete visit don't get a score.",
    id: "y4OkFJhLo/",
    description:
      "Text under the website's name when a UX audit could not check every market. total is a count such as 6 markets",
  },
  stop: {
    defaultMessage: "Stop",
    id: "rnIUvDc0xC",
    description: "Button that stops a running UX audit",
  },
  stopFailed: {
    defaultMessage: "Couldn't stop the audit",
    id: "gEjwqr2jWL",
    description: "Shown when a UX audit could not be stopped",
  },
  showReport: {
    defaultMessage: "See report",
    id: "hzaOmguI6O",
    description: "Button that opens the report of a UX audit",
  },
  marketDone: {
    defaultMessage: "Done",
    id: "nf/OoROzlS",
    description: "Status of a market that a UX audit has checked",
  },
  marketWaiting: {
    defaultMessage: "Waiting",
    id: "OuXuhjyo1w",
    description: "Status of a market that a UX audit has not started to check",
  },
  marketNotFinished: {
    defaultMessage: "Not finished",
    id: "GDXRV8kRKp",
    description:
      "Screen reader text of the icon beside a market that a UX audit couldn't check completely",
  },
  openingSiteOnPhone: {
    defaultMessage: "Opening the site on a phone",
    id: "ZWgF09gAFm",
    description: "Status of a market while a UX audit opens the website there",
  },
  openingSiteOnDesktop: {
    defaultMessage: "Opening the site on desktop",
    id: "WbA5rqh0Db",
    description: "Status of a market while a UX audit opens the website there",
  },
  checkingHomeOnPhone: {
    defaultMessage: "Checking the home page on a phone",
    id: "7DoLbsMZ3u",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingHomeOnDesktop: {
    defaultMessage: "Checking the home page on desktop",
    id: "/vdYzmdZ1E",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingPricingOnPhone: {
    defaultMessage: "Checking the pricing page on a phone",
    id: "fDthspKysM",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingPricingOnDesktop: {
    defaultMessage: "Checking the pricing page on desktop",
    id: "kEWZBolgor",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingProductOnPhone: {
    defaultMessage: "Checking a product page on a phone",
    id: "m2/2J7doBs",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingProductOnDesktop: {
    defaultMessage: "Checking a product page on desktop",
    id: "ps0LwILGyp",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingSignUpOnPhone: {
    defaultMessage: "Checking the sign-up page on a phone",
    id: "E/0HGA/EWI",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingSignUpOnDesktop: {
    defaultMessage: "Checking the sign-up page on desktop",
    id: "MfSTNVOECC",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingCheckoutOnPhone: {
    defaultMessage: "Checking the checkout on a phone",
    id: "Gu2ofMH4hP",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingCheckoutOnDesktop: {
    defaultMessage: "Checking the checkout on desktop",
    id: "n+7fxG9ck7",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingPaymentOnPhone: {
    defaultMessage: "Checking the payment page on a phone",
    id: "YqdNdAAZ31",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingPaymentOnDesktop: {
    defaultMessage: "Checking the payment page on desktop",
    id: "NnsAhmWioL",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingHelpOnPhone: {
    defaultMessage: "Checking the help pages on a phone",
    id: "8hO5Rb4ekq",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingHelpOnDesktop: {
    defaultMessage: "Checking the help pages on desktop",
    id: "pc2RdinYg2",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingOtherOnPhone: {
    defaultMessage: "Checking a page on a phone",
    id: "0U1uDWPj47",
    description: "Status of a market while a UX audit reads a page there",
  },
  checkingOtherOnDesktop: {
    defaultMessage: "Checking a page on desktop",
    id: "+pn745laFt",
    description: "Status of a market while a UX audit reads a page there",
  },
  problemCount: {
    defaultMessage: "{count, plural, =0 {No problems} one {# problem} other {# problems}}",
    id: "tb8t6nlb9N",
    description: "How many problems a UX audit found in one market",
  },
  blockedTitle: {
    defaultMessage: "Your site's bot protection stopped us",
    id: "fHXoKfpGBH",
    description: "Why a market couldn't be checked",
  },
  blockedText: {
    defaultMessage: "We don't get around blocks. Your team can allow our visits.",
    id: "WlbeAM3D/y",
    description: "Under the title that says bot protection stopped a visit",
  },
  blockedTextWithPage: {
    defaultMessage:
      "Stopped at: {page}. We don't get around blocks. Your team can allow our visits.",
    id: "VhOMdNaHf8",
    description:
      "Under the title that says bot protection stopped a visit. page is a kind of page, such as Pricing page",
  },
  showHowToAllow: {
    defaultMessage: "See how",
    id: "x2tV2CZG34",
    description: "Button that opens how a team lets our visits through its bot protection",
  },
  timedOutTitle: {
    defaultMessage: "Your site took too long to answer",
    id: "4vCjmILYPi",
    description: "Why a market couldn't be checked",
  },
  timedOutText: {
    defaultMessage: "This may be a problem for visitors there too.",
    id: "lqZ3UUm+YX",
    description: "Under the title that says the website took too long to answer",
  },
  failedTitle: {
    defaultMessage: "Something went wrong on our side",
    id: "cBm7UIEX5I",
    description: "Why a market couldn't be checked",
  },
  failedText: {
    defaultMessage: "Your site isn't the cause.",
    id: "d6v6fGQVWn",
    description: "Under the title that says something went wrong on our side",
  },
  countryUnavailableTitle: {
    defaultMessage: "Couldn't visit from this country",
    id: "tiEx6gP4id",
    description: "Why a market couldn't be checked",
  },
  countryUnavailableText: {
    defaultMessage: "The connection is on our side. Your site isn't the cause.",
    id: "Q8y8CoVMU9",
    description: "Under the title that says we couldn't visit the website from a country",
  },
  cancelledTitle: {
    defaultMessage: "The audit was stopped",
    id: "oOJ4hjmSs+",
    description: "Why a market couldn't be checked",
  },
  cancelledText: {
    defaultMessage: "We hadn't finished this market.",
    id: "BM9n4oxWUC",
    description: "Under the title that says the audit was stopped",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "yzULH/4W02",
    description: "Button that checks one market again",
  },
  auditedOnBoth: {
    defaultMessage: "Audited {time}. {pages} in {markets}, on phone and desktop.",
    id: "0Gb3O0nQKX",
    description:
      "Under the website's name in the report. time is a date with a time, pages is a count such as 84 pages, markets is a count such as 6 markets",
  },
  auditedOnPhone: {
    defaultMessage: "Audited {time}. {pages} in {markets}, on phone.",
    id: "V/n97Xycsw",
    description:
      "Under the website's name in the report. time is a date with a time, pages is a count such as 84 pages, markets is a count such as 6 markets",
  },
  auditedOnDesktop: {
    defaultMessage: "Audited {time}. {pages} in {markets}, on desktop.",
    id: "ejxYfgPoW2",
    description:
      "Under the website's name in the report. time is a date with a time, pages is a count such as 84 pages, markets is a count such as 6 markets",
  },
  auditedWithCheckout: {
    defaultMessage: "Audited {time}. {pages} in {markets}, and checkout.",
    id: "SuI9YOISsJ",
    description:
      "Under the website's name in the report. time is a date with a time, pages is a count such as 84 pages, markets is a count such as 6 markets",
  },
  auditedAndNext: {
    defaultMessage: "{audited} Next audit {date}.",
    id: "0y8DXNv3Ln",
    description:
      "Under the website's name in the report. audited is one or two sentences about the last audit, date is a day such as January 5",
  },
  repeatLabel: {
    defaultMessage: "Repeat",
    id: "AOJzp2Re4Y",
    description: "Name of the menu that says how often a website is audited",
  },
  repeatWeekly: {
    defaultMessage: "Weekly",
    id: "2hhdI5TZGR",
    description: "Choice in the menu that says how often a website is audited",
  },
  repeatNever: {
    defaultMessage: "Doesn't repeat",
    id: "7GP4gP2CXT",
    description: "Choice in the menu that says how often a website is audited",
  },
  repeatFailed: {
    defaultMessage: "Couldn't change the repeat",
    id: "R7w6YHcwGe",
    description: "Shown when the weekly audit could not be turned on or off",
  },
  pageCount: {
    defaultMessage: "{count, plural, one {# page} other {# pages}}",
    id: "C4TOw9HimU",
    description: "How many pages a UX audit read",
  },
  marketCount: {
    defaultMessage: "{count, plural, one {# market} other {# markets}}",
    id: "2Ngv+BvdCW",
    description: "How many countries a UX audit visited",
  },
  language: {
    defaultMessage: "Accept-Language: {language}",
    id: "7DqF3hrQGi",
    description: "An HTTP header, which stays in English. language is a code such as ja-JP",
  },
  reportParts: {
    defaultMessage: "Parts of the report",
    id: "94pcA2b5Su",
    description: "Screen reader name of the tabs in the report of a UX audit",
  },
  tabOverview: {
    defaultMessage: "Overview",
    id: "V6lY3PGzDW",
    description: "Tab with the scores and the biggest problems of a UX audit",
  },
  tabProblems: {
    defaultMessage: "Problems",
    id: "lPYMX1hia+",
    description: "Tab with every problem a UX audit found. Also the link back to it",
  },
  addNumbersText: {
    defaultMessage: "Add your visitor numbers to see what each problem could be worth a month.",
    id: "W+udAugyjj",
    description: "Notice at the top of the report of a UX audit",
  },
  addNumbers: {
    defaultMessage: "Add your numbers",
    id: "CTFVI5cmnv",
    description: "Button that opens the fields for visitor numbers",
  },
  scoreByMarket: {
    defaultMessage: "Score by market",
    id: "lxFS37+7+F",
    description: "Heading over the score of each market",
  },
  scoreMeaning: {
    defaultMessage: "100 means nothing in the way",
    id: "vUYB5EQWfs",
    description: "Explains the score of a market, which goes from 0 to 100",
  },
  scorePoor: {
    defaultMessage: "Poor",
    id: "kgChmyMZkx",
    description: "Label of a market with a low score",
  },
  scoreNeedsWork: {
    defaultMessage: "Needs work",
    id: "BibNHSR943",
    description: "Label of a market with a middle score",
  },
  scoreGood: {
    defaultMessage: "Good",
    id: "KRF+VSXiYb",
    description: "Label of a market with a high score",
  },
  changeNone: {
    defaultMessage: "No change",
    id: "CS8yhNImRb",
    description: "Beside the score of a market, compared with the audit before",
  },
  changeUp: {
    defaultMessage: "Up from {score}",
    id: "IbSzZfUpMr",
    description: "Beside the score of a market, compared with the audit before",
  },
  changeDown: {
    defaultMessage: "Down from {score}",
    id: "jWI2E8KKJa",
    description: "Beside the score of a market, compared with the audit before",
  },
  changeCheckedMore: {
    defaultMessage: "Checked more",
    id: "BZNxGigr+7",
    description:
      "Beside the score of a market that went down only because the checkout was checked for the first time",
  },
  checkoutIsNew: {
    defaultMessage:
      "Checkout is new in this audit. Scores that went down did so because we checked more, not because your site got worse.",
    id: "rdoulBodXv",
    description: "Note above the scores of the markets",
  },
  withoutScore: {
    defaultMessage:
      "{count, plural, one {# market without a score} other {# markets without a score}}",
    id: "RVZw4giSTU",
    description: "Under the scores, when some markets could not be checked",
  },
  withoutScoreText: {
    defaultMessage: "Our visits there didn't finish.",
    id: "YWUAorMhck",
    description: "Under the number of markets without a score",
  },
  seeWhy: {
    defaultMessage: "See why",
    id: "3DupTCgay+",
    description: "Button that opens why some markets have no score",
  },
  checkoutMissing: {
    defaultMessage: "Checkout not checked yet",
    id: "7d+QToQ9oY",
    description: "Under the scores, when the audit left out the checkout",
  },
  checkoutMissingText: {
    defaultMessage: "We can go through it as a guest. We never create accounts or pay.",
    id: "KGSP+bjQSh",
    description: "Under the title that says the checkout was not checked",
  },
  addCheckout: {
    defaultMessage: "Add checkout",
    id: "S6WbmI8iYv",
    description: "Button that adds the checkout to the audit",
  },
  checkoutUnfinished: {
    defaultMessage: "Checkout not finished in {markets}",
    id: "UoundChhrF",
    description: "Title of a line under the scores. markets is a list of countries",
  },
  checkoutNotFound: {
    defaultMessage: "We didn't find a way to the checkout, so it isn't in the score.",
    id: "WGyfKcPIo2",
    description: "Why the checkout was not checked",
  },
  checkoutNeedsAccount: {
    defaultMessage: "It asks for an account, and we never create one. It isn't in the score.",
    id: "Xu2uUCJyab",
    description: "Why the checkout was not checked",
  },
  checkoutStuck: {
    defaultMessage: "We couldn't get past a step as a guest. Problems before it are in the report.",
    id: "qTnX6VddXL",
    description: "Why the checkout was not checked to the end",
  },
  checkoutBlocked: {
    defaultMessage: "Your site's bot protection stopped us there. We don't get around blocks.",
    id: "KcoIeFJTVX",
    description: "Why the checkout was not checked",
  },
  checkoutFailed: {
    defaultMessage: "Something went wrong on our side. Your site isn't the cause.",
    id: "OLhnwDOXyq",
    description: "Why the checkout was not checked",
  },
  biggestProblem: {
    defaultMessage: "Biggest problem",
    id: "eG2MQSpgUa",
    description: "Small heading over the problem to fix first",
  },
  seeFix: {
    defaultMessage: "See fix",
    id: "JDOntqtK3i",
    description: "Button that opens a problem and how to fix it",
  },
  seeFixNamed: {
    defaultMessage: "See fix: {problem}",
    id: "JVJOuYae0X",
    description:
      "Screen reader name of the button that opens a problem. problem is a short sentence",
  },
  createIssue: {
    defaultMessage: "Create issue",
    id: "buWLDKAqoU",
    description: "Button that creates an issue for a problem",
  },
  topProblems: {
    defaultMessage: "Top problems",
    id: "zw409o8Ytk",
    description: "Heading over the problems to fix first",
  },
  whatsNew: {
    defaultMessage: "What's new",
    id: "n5RjBlxl2K",
    description: "Tab with the problems that are new or fixed since the audit before",
  },
  allProblems: {
    defaultMessage: "All problems",
    id: "ZnEr22P/Bh",
    description: "Tab with all problems, beside the ones that are new or fixed",
  },
  problemLists: {
    defaultMessage: "Lists of problems",
    id: "ixYFd6srWE",
    description: "Name of the two tabs What is new and All problems, for screen readers",
  },
  nothingNew: {
    defaultMessage: "Nothing is new or fixed since the last audit.",
    id: "oUddifJznE",
    description: "Shown in the tab with new and fixed problems when there are none",
  },
  changeFixed: {
    defaultMessage: "Fixed",
    id: "WFoA5I2UVr",
    description: "A problem that the last audit saw solved",
  },
  changeNew: {
    defaultMessage: "New",
    id: "gJ029VoNqe",
    description: "A problem that was not there in the audit before",
  },
  changeNewInCheckout: {
    defaultMessage: "New, in checkout",
    id: "22sW8r4r2T",
    description: "A problem in the checkout that was not there in the audit before",
  },
  seeAllProblems: {
    defaultMessage: "{count, plural, one {See all} other {See all #}}",
    id: "0hPCHR8Hkx",
    description: "Button that opens the list of every problem",
  },
  marketAndPriority: {
    defaultMessage: "{market}, {priority}",
    id: "qsl5R2cJna",
    description:
      "Under a problem on a phone. market is a country, priority is a word such as Fix first",
  },
  nothingFound: {
    defaultMessage: "We found no problems.",
    id: "h5tUsv9fxo",
    description: "Shown when a UX audit found nothing",
  },
  technicalChecks: {
    defaultMessage: "Technical checks",
    id: "3IyV+bjud7",
    description: "Title of the part of the report about technical checks",
  },
  technicalCounts: {
    defaultMessage: "{passed} passed, {toFix} to fix.",
    id: "I3ntblrtBR",
    description: "How many technical checks passed and failed",
  },
  technicalCountsWithBiggest: {
    defaultMessage: "{passed} passed, {toFix} to fix. The biggest: {biggest}",
    id: "C02bW6KK4O",
    description: "How many technical checks passed and failed. biggest is a short sentence",
  },
  seeChecks: {
    defaultMessage: "See checks",
    id: "uKQH3kykhq",
    description: "Button that opens the technical checks",
  },
  priorityFixFirst: {
    defaultMessage: "Fix first",
    id: "4Hyz1DDpgx",
    description: "Priority of a problem that gets in the way a lot",
  },
  priorityFixSoon: {
    defaultMessage: "Fix soon",
    id: "GlXG0MrStg",
    description: "Priority of a problem that gets in the way",
  },
  priorityMinor: {
    defaultMessage: "Minor",
    id: "wTKcNLP/SU",
    description: "Priority of a small problem",
  },
  levelLow: {
    defaultMessage: "Low",
    id: "GcjaZtskLg",
    description: "How much work a fix is, or how sure we are",
  },
  levelMedium: {
    defaultMessage: "Medium",
    id: "hsOhxEKD9K",
    description: "How much work a fix is, or how sure we are",
  },
  levelHigh: {
    defaultMessage: "High",
    id: "y4axZ9dJz6",
    description: "How much work a fix is, or how sure we are",
  },
  allMarkets: {
    defaultMessage: "All markets",
    id: "EN8I/1QRYW",
    description: "Option that shows the problems of every market",
  },
  marketFilter: {
    defaultMessage: "Market",
    id: "fOdmduIQ1c",
    description: "Screen reader name of the filter by market",
  },
  phoneAndDesktop: {
    defaultMessage: "Phone and desktop",
    id: "CnPxIAVelq",
    description: "Option that shows the problems on every device",
  },
  phone: {
    defaultMessage: "Phone",
    id: "uN2hkP0X+r",
    description: "Option that shows the problems on phones",
  },
  desktop: {
    defaultMessage: "Desktop",
    id: "xdFl36caSo",
    description: "Option that shows the problems on desktop",
  },
  deviceFilter: {
    defaultMessage: "Device",
    id: "8C9q+vBpf1",
    description: "Screen reader name of the filter by device",
  },
  stateFilter: {
    defaultMessage: "Status",
    id: "e/bYdXFu6H",
    description: "Name of the filter for open and dismissed problems",
  },
  stateOpen: {
    defaultMessage: "Open",
    id: "cLwQAr+z2x",
    description: "Filter for problems that people have not dismissed",
  },
  stateDismissed: {
    defaultMessage: "Dismissed",
    id: "EBC36mBnJ9",
    description: "Filter for problems that people decided not to fix",
  },
  noneDismissed: {
    defaultMessage: "No dismissed problems.",
    id: "Ac9DHP6QVa",
    description: "Shown in the table when nobody has dismissed a problem",
  },
  problemOrder: {
    defaultMessage: "Biggest problem first, then the easiest to fix.",
    id: "ghPP/AIYfg",
    description: "Says in which order the problems are",
  },
  noMatch: {
    defaultMessage: "No problems match these filters.",
    id: "x4WsDZlRhv",
    description: "Shown when the filters leave no problem",
  },
  columnProblem: {
    defaultMessage: "Problem",
    id: "ZgEFJFkVJK",
    description: "Column with the name of a problem",
  },
  columnMarket: {
    defaultMessage: "Market",
    id: "Kt931L79YA",
    description: "Column with the country a problem is in",
  },
  columnPriority: {
    defaultMessage: "Priority",
    id: "Jeq70Kk4ul",
    description: "Column with the priority of a problem",
  },
  columnEffort: {
    defaultMessage: "Effort",
    id: "njo65I9IrQ",
    description: "Column or label for how much work a fix is",
  },
  pageHome: {
    defaultMessage: "Home page",
    id: "JDR8C4Uz23",
    description: "The kind of page a problem is on",
  },
  pagePricing: {
    defaultMessage: "Pricing page",
    id: "C3ejzk8iBF",
    description: "The kind of page a problem is on",
  },
  pageProduct: {
    defaultMessage: "Product page",
    id: "Eb6AqgGTZN",
    description: "The kind of page a problem is on",
  },
  pageSignUp: {
    defaultMessage: "Sign-up page",
    id: "ZleSNNIKgS",
    description: "The kind of page a problem is on",
  },
  pageCheckout: {
    defaultMessage: "Checkout",
    id: "zdx/cENVug",
    description: "The kind of page a problem is on",
  },
  pagePayment: {
    defaultMessage: "Payment page",
    id: "qFMvUjCoNn",
    description: "The kind of page a problem is on",
  },
  pageHelp: {
    defaultMessage: "Help pages",
    id: "CVXXYNje50",
    description: "The kind of page a problem is on",
  },
  pageOther: {
    defaultMessage: "Other page",
    id: "PtYvZXUtGW",
    description: "The kind of page a problem is on",
  },
  problemSummary: {
    defaultMessage: "{priority}. {page} in {market}.",
    id: "9WXrgzzh6v",
    description:
      "Under the title of a problem, such as Fix first. Pricing page in Japan. page is the kind of page, market is a country",
  },
  problemSummaryNew: {
    defaultMessage: "{priority}. {page} in {market}. New on {date}.",
    id: "P9QFBjLx3s",
    description:
      "Under the title of a problem, such as Fix first. Pricing page in Japan. New on December 29.",
  },
  problemSummaryDismissed: {
    defaultMessage: "Dismissed. {page} in {market}.",
    id: "SaiZPpjH9I",
    description:
      "Under the title of a problem that people decided not to fix. page is the kind of page, market is a country",
  },
  dismiss: {
    defaultMessage: "Dismiss",
    id: "NWww574e31",
    description: "Button that closes a problem that people don't want to fix",
  },
  restore: {
    defaultMessage: "Restore",
    id: "7UumHNo/kr",
    description: "Button that puts a dismissed problem back in the report",
  },
  dismissedText: {
    defaultMessage: "This problem is left out of the report and the scores, in later audits too.",
    id: "AWGMQeIZ8G",
    description: "Shown on the page of a problem that people decided not to fix",
  },
  checkAgain: {
    defaultMessage: "Check again",
    id: "ry0fPFScfV",
    description: "Button that visits the page again to see if the problem is still there",
  },
  actionFailed: {
    defaultMessage: "That didn't work",
    id: "NuSXxcWpDA",
    description: "Shown when a problem could not be dismissed or checked again",
  },
  whereItWorks: {
    defaultMessage: "{market}, where it works",
    id: "HfjwKL1rsJ",
    description: "Under a screenshot of the same page in a market without the problem",
  },
  problemCapture: {
    defaultMessage: "Screenshot of the website in {market}, with the problem marked",
    id: "FUSpwMP/PT",
    description:
      "Screen reader text for a screenshot with a frame around a problem. market is a country",
  },
  siteCapture: {
    defaultMessage: "Screenshot of the website in {market}",
    id: "vLhbUrkRzP",
    description: "Screen reader text for a screenshot of the website. market is a country",
  },
  whyItMatters: {
    defaultMessage: "Why it matters",
    id: "njvhbhLODn",
    description: "Heading over what a problem means for visitors",
  },
  howToFix: {
    defaultMessage: "How to fix it",
    id: "iCWnZs4YjD",
    description: "Heading over what to change",
  },
  howWeChecked: {
    defaultMessage: "How we checked",
    id: "w4mlDF/Kqn",
    description: "Heading over the facts about our visit",
  },
  visitedFrom: {
    defaultMessage: "Visited from",
    id: "5FgEcetShs",
    description: "Label for the city and language of our visit",
  },
  placeAndLanguage: {
    defaultMessage: "{place}, in {language}",
    id: "THj76Ux3Sc",
    description: "Where a visit came from and its language, such as Tokyo, in Japanese",
  },
  device: {
    defaultMessage: "Device",
    id: "QIQGPBXuTP",
    description: "Label for the phone or computer of our visit",
  },
  when: {
    defaultMessage: "When",
    id: "fNzsYTd3aa",
    description: "Label for the date and time of our visit",
  },
  howSure: {
    defaultMessage: "How sure",
    id: "OIfmelhIrP",
    description: "Label for how sure we are that this is a problem",
  },
  technicalDetails: {
    defaultMessage: "Technical details",
    id: "vBltU6QCE2",
    description: "Heading over the facts for developers",
  },
  pageAddress: {
    defaultMessage: "Page",
    id: "hvy4rDdgXS",
    description: "Label for the address of the page with the problem",
  },
  element: {
    defaultMessage: "Element",
    id: "dwiyKFmLC5",
    description: "Label for the part of the page, as a CSS selector",
  },
  found: {
    defaultMessage: "Found",
    id: "v1TucuSRsN",
    description: "Label for what was on the page",
  },
  expectedIn: {
    defaultMessage: "Expected in {market}",
    id: "ZPTaeTCh5u",
    description: "Label for what visitors in a country expect",
  },
  response: {
    defaultMessage: "Response",
    id: "Knzex3qWgF",
    description: "Label for how the server answered",
  },
  askedFor: {
    defaultMessage: "We asked for",
    id: "5zB0rjZtlr",
    description: "Label for the language header of our visit",
  },
  timeZone: {
    defaultMessage: "Time zone",
    id: "UZDRmRbVwm",
    description: "Label for the time zone of our visit",
  },
  pageLoad: {
    defaultMessage: "Page load",
    id: "SDuS8PjKn1",
    description: "Label for how long the page took to load",
  },
  loadSeconds: {
    defaultMessage: "{seconds} for the main content",
    id: "QTL/imkA33",
    description: "How long the page took to load. seconds is a time, such as 2.1 sec",
  },
  noAuditYet: {
    defaultMessage: "There is no audit yet. Ask someone who runs audits to start one.",
    id: "rMbxfe/57/",
    description: "Shown to people who may not run a UX audit, when there is none",
  },
});
