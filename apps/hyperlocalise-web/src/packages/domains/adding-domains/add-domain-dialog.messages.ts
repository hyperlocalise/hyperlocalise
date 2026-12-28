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

export const addDomainDialogMessages = defineMessages({
  title: {
    id: "GvUbPf6mr6",
    defaultMessage: "Add a domain",
    description: "Dialog title",
  },
  description: {
    id: "JNdoGRjKr4",
    defaultMessage: "Connect a domain, verify ownership, and choose the markets to research.",
    description: "Dialog description",
  },
  editLocalesTitle: {
    id: "5GNYqRMz0+",
    defaultMessage: "Edit languages",
    description: "Dialog title when editing saved research locales",
  },
  editLocalesHelp: {
    id: "O8Ixm+Rsvu",
    defaultMessage: "These languages apply to every research view for {domain}.",
    description: "Help text when editing saved research locales",
  },
  detailsStep: {
    defaultMessage: "Domain",
    id: "b77NR2exB4",
    description: "Stepper label",
  },
  connectStep: {
    defaultMessage: "Verify",
    id: "riommmxr6w",
    description: "Stepper label",
  },
  marketsStep: {
    defaultMessage: "Markets",
    id: "16TdQ8ugES",
    description: "Stepper label",
  },
  domainLabel: {
    id: "PNbl++WTJZ",
    defaultMessage: "Domain",
    description: "Domain field label",
  },
  domainPlaceholder: {
    id: "RyWMmOUI3f",
    defaultMessage: "example.com",
    description: "Domain field placeholder",
  },
  domainDescription: {
    id: "pSbrixngtF",
    defaultMessage: "Use your root domain without a path.",
    description: "Domain field help",
  },
  preparing: {
    id: "truVoWHnsU",
    defaultMessage: "Preparing…",
    description: "Loading button label",
  },
  continue: {
    id: "3UtT5HKUXH",
    defaultMessage: "Continue",
    description: "Continue button label",
  },
  verifyDomain: {
    id: "fUsluXqG6t",
    defaultMessage: "Verify {domain}",
    description: "Verification heading",
  },
  verificationMethod: {
    defaultMessage: "Verify with",
    id: "t5IDmXo3vO",
    description: "Verification method label",
  },
  dnsTxt: {
    defaultMessage: "DNS record",
    id: "x/Cb+BMr3s",
    description: "Verification method",
  },
  dnsTxtDescription: {
    defaultMessage: "Recommended. Add a TXT record where you manage your domain.",
    id: "xOnno6YJNk",
    description: "Verification method help",
  },
  htmlFile: {
    id: "lg/OPVxZqL",
    defaultMessage: "HTML file",
    description: "Verification method",
  },
  htmlFileDescription: {
    defaultMessage: "Upload a file to your site.",
    id: "z2+eUSqHg1",
    description: "Verification method help",
  },
  metaTag: {
    id: "QDnUDnYpNK",
    defaultMessage: "Meta tag",
    description: "Verification method",
  },
  metaTagDescription: {
    id: "MNN5hxxIee",
    defaultMessage: "Add a tag to your homepage.",
    description: "Verification method help",
  },
  host: {
    id: "bfD0UZF1jK",
    defaultMessage: "Host",
    description: "DNS record field",
  },
  type: {
    id: "6yaavRBz1O",
    defaultMessage: "Type",
    description: "DNS record field",
  },
  value: {
    id: "pub66zuKea",
    defaultMessage: "Value",
    description: "DNS record field",
  },
  path: {
    id: "1rDYh6A91a",
    defaultMessage: "Path",
    description: "Verification file field",
  },
  contents: {
    id: "F/MRja++5U",
    defaultMessage: "Contents",
    description: "Verification file field",
  },
  metaInstruction: {
    defaultMessage: "Add this tag to the head of your homepage.",
    id: "lHddYv9C+f",
    description: "Meta tag instruction",
  },
  dnsPropagation: {
    defaultMessage:
      "Add this TXT record where you manage your domain. It can take a few minutes to work.",
    id: "NxnvAtQBYX",
    description: "DNS help",
  },
  fileReachable: {
    defaultMessage: "Put this file on your site, at exactly this path.",
    id: "xy1OsF0O/f",
    description: "File verification help",
  },
  checkedLater: {
    defaultMessage: "We check it when you add the domain, in the next step.",
    id: "VL+l7IX5Xz",
    description: "Footer of the Verify step of Add a domain: nothing is checked yet",
  },
  back: { id: "oo/YC7RzA/", defaultMessage: "Back", description: "Back button label" },
  findingMarkets: {
    id: "luuUuOK83f",
    defaultMessage: "Finding recommended markets…",
    description: "Markets loading status",
  },
  strongSignal: {
    id: "zjudWIklTn",
    defaultMessage: "Strong signal",
    description: "Market tier",
  },
  emergingSignal: {
    id: "Dr9mxEYa6s",
    defaultMessage: "Emerging signal",
    description: "Market tier",
  },
  newOpportunity: {
    id: "zRMNg+Lp1z",
    defaultMessage: "New opportunity",
    description: "Market tier",
  },
  rankingKeywords: {
    id: "51ptwlKYv3",
    defaultMessage: "{count, plural, one {# ranking keyword} other {# ranking keywords}}",
    description: "Market metric",
  },
  estimatedVisits: {
    id: "2BVYMr/IqO",
    defaultMessage: "{count, plural, one {{visits} visit} other {{visits} visits}}",
    description:
      "Market metric in Add a domain: estimated visits from search. {visits} is the number with the sign for an estimate, such as ~2,300",
  },
  topTen: {
    defaultMessage: "{count} in the top 10",
    id: "SE/4BIcI4d",
    description: "Market metric",
  },
  createProject: {
    id: "csuMeaGNQo",
    defaultMessage: "Create new project",
    description: "Project option",
  },
  namedAfterDomain: {
    id: "ecyqxH2Yby",
    defaultMessage: "Named after this domain",
    description: "Project option help",
  },
  existingProject: {
    id: "BdNQiw66N3",
    defaultMessage: "Use existing project",
    description: "Project option",
  },
  leaveUnassigned: {
    id: "Fe3r00g1BD",
    defaultMessage: "Leave unassigned",
    description: "Project option",
  },
  assignLater: {
    id: "COekQctDK+",
    defaultMessage: "Assign it later",
    description: "Project option help",
  },
  selectExisting: {
    id: "cF5KFpXkuE",
    defaultMessage: "Select a project",
    description: "Project select placeholder",
  },
  saveSelectedMarkets: {
    id: "FgFTX9ttZW",
    defaultMessage: "Save markets",
    description: "Submit button label when editing linked domain markets",
  },
  marketSelectionRequired: {
    id: "gV0ro12ITy",
    defaultMessage: "Select at least one market to continue.",
    description: "Required market selection validation message",
  },
  invalidDomain: {
    id: "ezTvHw7x6I",
    defaultMessage: "Enter a valid domain, like example.com.",
    description: "Domain validation error",
  },
  duplicateDomain: {
    id: "95cBgTM22v",
    defaultMessage: "This domain is already linked. Edit its research markets instead.",
    description: "Duplicate domain error",
  },
  startError: {
    defaultMessage: "Couldn't add this domain.",
    id: "M05Fa5ZkYK",
    description: "Title when claiming a domain failed, over the reason",
  },
  recommendationsError: {
    id: "Ddmwj+nLRm",
    defaultMessage: "Couldn't load market recommendations.",
    description: "Market recommendation error",
  },
  saveMarketsError: {
    id: "IVahqA1Mnv",
    defaultMessage: "Couldn't save research markets.",
    description: "Market save error",
  },
  addError: {
    defaultMessage: "Couldn't add {domain}.",
    id: "kW1V6Aojdd",
    description:
      "Title when verifying and linking a domain failed, over the reason, such as a missing TXT record",
  },
  addDomain: {
    defaultMessage: "Verify and add",
    id: "x/vM8aSEke",
    description: "Last button of Add a domain: checks who owns the domain, then links it",
  },
  searchMarkets: {
    defaultMessage: "Search markets…",
    id: "AfwJ8CzX8j",
    description: "Search field over the list of research markets, such as French (France)",
  },
  noMarketFound: {
    defaultMessage: "No market matches “{search}”.",
    id: "7O0EQ06tfZ",
    description: "Shown in the list of research markets when the search finds nothing",
  },
  marketNeeded: {
    defaultMessage: "Choose at least one market",
    id: "Emm3yGgBm3",
    description: "Footer of the Markets step while no research market is ticked",
  },
  marketCount: {
    defaultMessage: "{count, plural, one {# market chosen} other {# markets chosen}}",
    id: "lA3yKXTe7H",
    description: "Footer of the Markets step: how many research markets are ticked",
  },
  marketLimitReached: {
    defaultMessage: "{max} markets chosen, the most a domain can have",
    id: "nEBiuH9ROY",
    description: "Footer of the Markets step, when no more research markets can be ticked",
  },
  project: {
    defaultMessage: "Project",
    id: "pUbv/lZU2g",
    description: "Names the field for the project that a domain goes to",
  },
  newProject: {
    defaultMessage: "New project {name}",
    id: "PSPSwpiiF8",
    description:
      "The chosen project of a domain, when adding it makes one with the domain as its name",
  },
  projectsFailed: {
    defaultMessage: "Couldn't load your projects.",
    id: "V8Iy2Bz+2h",
    description: "In the project menu of Add a domain, over the choices that don't need a project",
  },
  domainRequired: {
    defaultMessage: "Enter a domain, such as example.com.",
    id: "iBpDXE36q9",
    description: "Error when people continue without a domain",
  },
});
