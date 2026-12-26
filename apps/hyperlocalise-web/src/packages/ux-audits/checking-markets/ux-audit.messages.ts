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
    defaultMessage: "See what gets in the way in each market",
    id: "tEoJUJCLjp",
    description: "Title of the first screen of a UX audit, where people enter their website",
  },
  startDescription: {
    defaultMessage:
      "We visit your website as someone in each market would, and show you the problem to fix first.",
    id: "BYHOE4FVV7",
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
  marketsPlaceholder: {
    defaultMessage: "Search markets",
    id: "CHQXNJW4Tv",
    description: "Placeholder of the field for the markets of a UX audit when none is chosen",
  },
  marketsHelp: {
    defaultMessage: "Each market adds time to the check. You can change them later.",
    id: "0bKF95ijNN",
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
  tooManyMarkets: {
    defaultMessage: "Choose {count, plural, one {# market} other {up to # markets}} for one check.",
    id: "EYIuD8rFyx",
    description: "Error under the markets field of a UX audit when too many are chosen",
  },
  noMarketFound: {
    defaultMessage: "No market found",
    id: "aKnUB8ja0A",
    description: "Shown in the list of markets when the search finds nothing",
  },
  removeMarket: {
    defaultMessage: "Remove {market}",
    id: "OZ6d7B7FuX",
    description: "Screen reader name of the button that removes a market from a UX audit",
  },
  start: {
    defaultMessage: "Check my site",
    id: "b+UtKDlPBS",
    description: "Button that starts a UX audit of a website",
  },
  startFailed: {
    defaultMessage: "Couldn't start the check",
    id: "AkD1qNj+9n",
    description: "Shown when a UX audit could not be started",
  },
  publicPagesOnly: {
    defaultMessage: "We only read public pages, and never submit a form.",
    id: "HBM+77rXQp",
    description: "Note under the button that starts a UX audit",
  },
  progressTitle: {
    defaultMessage: "Checking {site}",
    id: "4/b0mnKlYk",
    description: "Title while a UX audit runs. site is a domain, such as example.com",
  },
  progressDescription: {
    defaultMessage: "You can leave this page. The check goes on, and the results will be here.",
    id: "dKA1jJEWwA",
    description: "Text under the title while a UX audit runs",
  },
  checkingMarkets: {
    defaultMessage: "Checking markets",
    id: "x4Lkze9ks/",
    description:
      "Label of the progress bar while a UX audit runs. A count, such as 2 of 4, follows it",
  },
  cancelFailed: {
    defaultMessage: "Couldn't cancel the check",
    id: "c+IS6plQ9d",
    description: "Shown when a UX audit could not be cancelled",
  },
  marketQueued: {
    defaultMessage: "Waiting",
    id: "OuXuhjyo1w",
    description: "Status of a market that a UX audit has not started to check",
  },
  marketChecking: {
    defaultMessage: "Checking",
    id: "Qj/0puGAMM",
    description: "Status of a market that a UX audit is checking now",
  },
  marketChecked: {
    defaultMessage: "Checked",
    id: "mdy7jeWjwo",
    description: "Status of a market that a UX audit has checked",
  },
  marketNotFinished: {
    defaultMessage: "Not finished",
    id: "0nDtIhhZVr",
    description: "Status of a market that a UX audit couldn't check completely",
  },
  noPageYet: {
    defaultMessage: "No page opened yet",
    id: "wKinq3HeiY",
    description: "Shown for a market when the UX audit has not opened a page there",
  },
  latestCapture: {
    defaultMessage: "Screenshot of the website in {market}",
    id: "vLhbUrkRzP",
    description: "Screen reader text for a screenshot of the website. market is a country",
  },
  problemCapture: {
    defaultMessage: "Screenshot of the website in {market}, with the problem marked",
    id: "FUSpwMP/PT",
    description:
      "Screen reader text for a screenshot with a frame around a problem. market is a country",
  },
  fixFirstTitle: {
    defaultMessage: "Start with {market}: {problem}",
    id: "CDZ3c4GWg/",
    description:
      "Title of the results of a UX audit. market is a country, problem is a short sentence such as Prices show in US dollars",
  },
  openFixFirst: {
    defaultMessage: "See the problem",
    id: "kkGLbpDJ89",
    description: "Button that opens the problem to fix first in the results of a UX audit",
  },
  startAgain: {
    defaultMessage: "New check",
    id: "5Wf1GLUaST",
    description: "Button in the results that opens the first screen of a UX audit again",
  },
  nothingFoundTitle: {
    defaultMessage: "We found no problems on {site}",
    id: "/zik2zWbIe",
    description: "Title of the results when a UX audit found nothing. site is a domain",
  },
  nothingFoundDescription: {
    defaultMessage: "Nothing got in the way on the public pages we read.",
    id: "KaK5ed4Xmb",
    description: "Text of the results when a UX audit found nothing",
  },
  notCheckedTitle: {
    defaultMessage: "We couldn't check {site}",
    id: "uaRUIrP9wW",
    description: "Title of the results when no market could be checked. site is a domain",
  },
  notCheckedDescription: {
    defaultMessage: "The reason is shown for each market.",
    id: "+K6iB96+bZ",
    description: "Text of the results when no market could be checked",
  },
  labelFixFirst: {
    defaultMessage: "Fix first",
    id: "0D8sL70REm",
    description: "Label of the market with the problem to fix first",
  },
  labelNeedsWork: {
    defaultMessage: "Needs work",
    id: "GyWCz2oKQb",
    description: "Label of a market with problems that get in the way",
  },
  labelWorksWell: {
    defaultMessage: "Works well",
    id: "HqUAXQ8aZr",
    description: "Label of a market without problems, or only small ones",
  },
  nothingFound: {
    defaultMessage: "No problems found",
    id: "YMQluki34a",
    description: "Shown for a market where a UX audit found nothing",
  },
  otherProblems: {
    defaultMessage: "{count, plural, one {# more problem} other {# more problems}}",
    id: "lvg9KAh6Iy",
    description: "How many problems a market has besides the one that is shown",
  },
  openProblem: {
    defaultMessage: "See details",
    id: "93+GSjX86/",
    description: "Button that opens the details of a problem",
  },
  openProblemNamed: {
    defaultMessage: "See details: {problem}",
    id: "PIgnolgs82",
    description:
      "Screen reader name of the button that opens a problem. problem is a short sentence",
  },
  showAllProblems: {
    defaultMessage: "{count, plural, one {See the problem in the list} other {See all # problems}}",
    id: "dPtggx+AWg",
    description: "Button that opens the list of every problem a UX audit found",
  },
  reasonBlocked: {
    defaultMessage: "The website blocked our visit.",
    id: "aCIhTf2o7j",
    description: "Why a market couldn't be checked completely",
  },
  reasonTimedOut: {
    defaultMessage: "The website took too long to answer.",
    id: "WDpSr857B6",
    description: "Why a market couldn't be checked completely",
  },
  reasonFailed: {
    defaultMessage: "Something went wrong on our side.",
    id: "gqGOS+9ol7",
    description: "Why a market couldn't be checked completely",
  },
  reasonCountryUnavailable: {
    defaultMessage: "We couldn't visit the website from this country.",
    id: "otiEIWXIrS",
    description: "Why a market couldn't be checked",
  },
  reasonCancelled: {
    defaultMessage: "The check was cancelled.",
    id: "kcyoF0FV52",
    description: "Why a market couldn't be checked completely",
  },
  stoppedAtSignIn: {
    defaultMessage: "We got as far as the sign-in page.",
    id: "mItwKlD7bb",
    description: "How far the visit got in a market. It is not a problem of the website",
  },
  stoppedAtCode: {
    defaultMessage: "We got as far as the page that asks for a code.",
    id: "81jur3uXoW",
    description: "How far the visit got in a market. It is not a problem of the website",
  },
  stoppedAtPayment: {
    defaultMessage: "We got as far as the payment step.",
    id: "D+X6JPFfRd",
    description: "How far the visit got in a market. It is not a problem of the website",
  },
  checkedPagesTitle: {
    defaultMessage: "What we checked",
    id: "C4zmjaLbln",
    description: "Title of the list of pages that a UX audit opened",
  },
  checkedPagesDescription: {
    defaultMessage: "The public pages of {site} that we opened, in every market together.",
    id: "zSQCZPtmav",
    description: "Text under the title of the list of pages that a UX audit opened",
  },
  verifyNote: {
    defaultMessage:
      "This check covers public pages. Verify your site to check sign-up and checkout too.",
    id: "7Zk9Rsq93/",
    description: "Note under the results of a UX audit of a website the workspace has not verified",
  },
  verifySite: {
    defaultMessage: "Verify your site",
    id: "jvJhqUGcQ8",
    description: "Button that opens the steps to verify a website",
  },
  backToResults: {
    defaultMessage: "Back to results",
    id: "aEFnVkNUeY",
    description: "Button that goes from the list of problems back to the results of a UX audit",
  },
  findingsTitle: {
    defaultMessage: "All problems",
    id: "YVgk+Uz8oU",
    description: "Title of the list of every problem a UX audit found",
  },
  findingsDescription: {
    defaultMessage: "The one to fix first is on top.",
    id: "4bnHAabzqA",
    description: "Text under the title of the list of problems of a UX audit",
  },
  whatVisitorsSee: {
    defaultMessage: "What visitors run into",
    id: "bdG+U2qOjb",
    description: "Title above the description of a problem",
  },
  whatToChange: {
    defaultMessage: "What to change",
    id: "5fRo88+L5i",
    description: "Title above the advice for a problem",
  },
  openPage: {
    defaultMessage: "Open the page",
    id: "VdCWs8TaZK",
    description: "Link that opens the page of the website where a problem is",
  },
  noAuditYet: {
    defaultMessage: "No check has run yet.",
    id: "72g9Ro4vwJ",
    description: "Shown to people who may not run a UX audit when there is none",
  },
});
