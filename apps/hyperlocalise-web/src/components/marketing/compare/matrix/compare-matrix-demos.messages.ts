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

export const matrixDemoMessages = defineMessages({
  websiteCopy: {
    defaultMessage: "Website copy",
    id: "9m16JBLqhy",
    description: "Compare matrix, working example of a feature: title of a sample project",
  },
  sampleNumbers: {
    defaultMessage: "Sample numbers",
    id: "BsPnmftkKN",
    description:
      "Compare matrix, working example of a feature: label saying that the numbers are made up",
  },
  sampleRates: {
    defaultMessage: "Sample rates",
    id: "O9RLM43sZS",
    description:
      "Compare matrix, working example of a feature: label saying that the prices are made up",
  },
  japanese: {
    defaultMessage: "Japanese",
    id: "GWArgT/e0N",
    description: "Compare matrix, working example of a feature: language name",
  },
  vietnamese: {
    defaultMessage: "Vietnamese",
    id: "AM2VdgRI/M",
    description: "Compare matrix, working example of a feature: language name",
  },
  undo: {
    defaultMessage: "Undo",
    id: "QpNesUgCbU",
    description:
      "Compare matrix, working example of a feature: button that takes the last change back",
  },
  offlineField: {
    defaultMessage: "Japanese text",
    id: "igfUMUFWYl",
    description:
      "Compare matrix, working example of a feature: label of a field with a sample text",
  },
  internet: {
    defaultMessage: "Internet",
    id: "qY4tI2jb8T",
    description:
      "Compare matrix, working example of a feature: name of a switch that turns the sample connection on and off",
  },
  save: {
    defaultMessage: "Save",
    id: "VV3BPMhrMK",
    description: "Compare matrix, working example of a feature: button that saves the sample text",
  },
  offlineStart: {
    defaultMessage: "Connected. Turn the internet off, then save.",
    id: "T5cPED1zbl",
    description: "Compare matrix, working example of a feature: tells the visitor what to try",
  },
  offlineOff: {
    defaultMessage: "Offline. Keep going, nothing stops.",
    id: "aHsUEuzKgo",
    description:
      "Compare matrix, working example of a feature: state after the sample connection is turned off",
  },
  offlineWaiting: {
    defaultMessage:
      "Kept on this Mac. {count, plural, one {# change} other {# changes}} waiting to be sent.",
    id: "BMIpjlwzkr",
    description:
      "Compare matrix, working example of a feature: state after saving without a connection",
  },
  offlineSent: {
    defaultMessage: "Back online. {count, plural, one {# change} other {# changes}} sent.",
    id: "6tP2gk69yB",
    description:
      "Compare matrix, working example of a feature: state after the sample connection is turned on again",
  },
  offlineOn: {
    defaultMessage: "Connected.",
    id: "t0qDRTu+Ct",
    description:
      "Compare matrix, working example of a feature: state after the connection is turned on and nothing was waiting",
  },
  offlineSaved: {
    defaultMessage: "Saved for everyone.",
    id: "rrddvwx615",
    description:
      "Compare matrix, working example of a feature: state after saving with a connection",
  },
  offlineEmpty: {
    defaultMessage: "Write something first.",
    id: "waQuHU/T6t",
    description: "Compare matrix, working example of a feature: state after saving an empty text",
  },
  liveField: {
    defaultMessage: "Vietnamese text",
    id: "dHuPX6ZjfS",
    description:
      "Compare matrix, working example of a feature: label of a field with a sample text",
  },
  liveYou: {
    defaultMessage: "You",
    id: "Te2Ld88JQd",
    description:
      "Compare matrix, working example of a feature: mark on the string that the visitor has open",
  },
  liveStart: {
    defaultMessage: "Mai is on the second string. You are on the third.",
    id: "f0ODBT2qdQ",
    description:
      "Compare matrix, working example of a feature: state with two people in one file. Mai is a person",
  },
  liveTyping: {
    defaultMessage: "Mai is typing…",
    id: "G1gAoXEBlJ",
    description:
      "Compare matrix, working example of a feature: state while the other person types. Mai is a person",
  },
  liveDone: {
    defaultMessage: "You both see it, letter by letter.",
    id: "Z/1FxPZ2Nm",
    description:
      "Compare matrix, working example of a feature: state after the other person has typed",
  },
  liveWatch: {
    defaultMessage: "Watch Mai type",
    id: "jbdEj0mJeQ",
    description:
      "Compare matrix, working example of a feature: button that plays the example again. Mai is a person",
  },
  questionTitle: {
    defaultMessage: "Question on “Home”",
    id: "9ejUkp6KtP",
    description:
      "Compare matrix, working example of a feature: title of a sample question thread. Home is an English menu item",
  },
  questionText: {
    defaultMessage: "Is this a house, or the first page of the app?",
    id: "izWk/eQ7mi",
    description:
      "Compare matrix, working example of a feature: a colleague’s question about the English word Home",
  },
  agent: {
    defaultMessage: "Agent",
    id: "+NZoEyZGq6",
    description: "Compare matrix, working example of a feature: name of the AI agent in a thread",
  },
  questionAnswer: {
    defaultMessage: "The first page of the app. It is a menu item, found here:",
    id: "pTLwmRiJNm",
    description:
      "Compare matrix, working example of a feature: the agent’s answer, followed by a line of code",
  },
  questionWaiting: {
    defaultMessage:
      "{count, plural, one {# language waits} other {# languages wait}} for the same answer.",
    id: "iRQt8hVfRJ",
    description:
      "Compare matrix, working example of a feature: state before the question is answered",
  },
  questionDone: {
    defaultMessage:
      "Answered once. {count, plural, one {# language} other {All # languages}} can read it.",
    id: "cMecgCfOZz",
    description:
      "Compare matrix, working example of a feature: state after the question is answered",
  },
  questionAsk: {
    defaultMessage: "Ask the agent",
    id: "z4hxeGmwKI",
    description:
      "Compare matrix, working example of a feature: button that shows the agent’s answer",
  },
  startAgain: {
    defaultMessage: "Start again",
    id: "OLnKhghP9E",
    description: "Compare matrix, working example of a feature: button that resets the example",
  },
  ignoreLeft: {
    defaultMessage:
      "{count, plural, =0 {Nothing left to check} one {# QA issue left} other {# QA issues left}}",
    id: "NDK9X5s3/y",
    description: "Compare matrix, working example of a feature: title with the number of QA issues",
  },
  ignore: {
    defaultMessage: "Ignore…",
    id: "wZ2EP15Pub",
    description:
      "Compare matrix, working example of a feature: button that asks for a reason and then hides a QA issue",
  },
  ignoreReasons: {
    defaultMessage: "Reason",
    id: "6m6ovnf9Uh",
    description:
      "Compare matrix, working example of a feature: name of the group of reasons, for screen readers",
  },
  reasonMarket: {
    defaultMessage: "Intentional for this market",
    id: "ik1BUu0P9n",
    description: "Compare matrix, working example of a feature: reason for ignoring a QA issue",
  },
  reasonBrand: {
    defaultMessage: "Brand or product term",
    id: "04Z/AaPshP",
    description: "Compare matrix, working example of a feature: reason for ignoring a QA issue",
  },
  reasonNot: {
    defaultMessage: "Not a real issue",
    id: "eZpYDG23cp",
    description: "Compare matrix, working example of a feature: reason for ignoring a QA issue",
  },
  issueStop: {
    defaultMessage: "Full stop is missing",
    id: "R8Aov7vX/A",
    description: "Compare matrix, working example of a feature: name of a QA issue",
  },
  issueSame: {
    defaultMessage: "Same as the source",
    id: "9cDwnvrPXJ",
    description: "Compare matrix, working example of a feature: name of a QA issue",
  },
  issueLong: {
    defaultMessage: "Much longer than the source",
    id: "aDm54Fg8mU",
    description: "Compare matrix, working example of a feature: name of a QA issue",
  },
  asYouType: {
    defaultMessage: "As you type",
    id: "CkYEZoiETt",
    description: "Compare matrix, working example of a feature: label saying when the check runs",
  },
  spellJa: {
    defaultMessage:
      "Wrong character. In Japanese, “saved” is written 保存. 保損 is a typing mistake.",
    id: "tmWN+mTiHD",
    description:
      "Compare matrix, working example of a feature: explains a spelling mistake in Japanese",
  },
  spellDe: {
    defaultMessage: "Wrong case after “mit”. “Editor” is masculine, so it needs “dem”.",
    id: "2a36mM4tzS",
    description:
      "Compare matrix, working example of a feature: explains a grammar mistake in German",
  },
  spellUse: {
    defaultMessage: "Use “{word}”",
    id: "4Xv6bkiFnu",
    description:
      "Compare matrix, working example of a feature: button that puts the suggested word in the text",
  },
  spellDone: {
    defaultMessage: "Both lines read well now.",
    id: "2iApjH3Njk",
    description:
      "Compare matrix, working example of a feature: state after both mistakes are fixed",
  },
  strings: {
    defaultMessage: "Strings",
    id: "oqYS2mZKZy",
    description: "Compare matrix, working example of a feature: title of a list of sample texts",
  },
  filterMode: {
    defaultMessage: "How filters work together",
    id: "RNY/kZ+rNk",
    description:
      "Compare matrix, working example of a feature: name of a pair of buttons, for screen readers",
  },
  matchAll: {
    defaultMessage: "Match all",
    id: "3DPPPUQJ2A",
    description:
      "Compare matrix, working example of a feature: button: show strings that fit every filter",
  },
  matchAny: {
    defaultMessage: "Match any",
    id: "s3tM9/mY9c",
    description:
      "Compare matrix, working example of a feature: button: show strings that fit at least one filter",
  },
  filters: {
    defaultMessage: "Filters",
    id: "yX8IqA98SH",
    description:
      "Compare matrix, working example of a feature: name of the group of filters, for screen readers",
  },
  notReviewed: {
    defaultMessage: "Not reviewed",
    id: "ufrOMUisEg",
    description: "Compare matrix, working example of a feature: filter, and mark on a string",
  },
  hasIssue: {
    defaultMessage: "QA issue",
    id: "nZq5CikuuX",
    description: "Compare matrix, working example of a feature: filter, and mark on a string",
  },
  openQuery: {
    defaultMessage: "Open query",
    id: "YkRU8Ga0hW",
    description:
      "Compare matrix, working example of a feature: filter, and mark on a string with an unanswered query",
  },
  filterCount: {
    defaultMessage: "{shown} of {total}",
    id: "1getW5Rdcs",
    description: "Compare matrix, working example of a feature: how many strings fit the filters",
  },
  filterNone: {
    defaultMessage: "No string fits all of these.",
    id: "stjMhUFFok",
    description:
      "Compare matrix, working example of a feature: shown when no string fits the filters",
  },
  market: {
    defaultMessage: "Market",
    id: "vsM2LKFi1g",
    description:
      "Compare matrix, working example of a feature: name of the group of country buttons, for screen readers",
  },
  japan: {
    defaultMessage: "Japan",
    id: "pT4pM6gDe6",
    description: "Compare matrix, working example of a feature: country name",
  },
  netherlands: {
    defaultMessage: "Netherlands",
    id: "8taAoP7qoF",
    description: "Compare matrix, working example of a feature: country name",
  },
  vietnam: {
    defaultMessage: "Vietnam",
    id: "YXRHDmJk8I",
    description: "Compare matrix, working example of a feature: country name",
  },
  howFar: {
    defaultMessage: "How far to change it",
    id: "awIi6sBAli",
    description:
      "Compare matrix, working example of a feature: name of the group of buttons, for screen readers",
  },
  translate: {
    defaultMessage: "Translate",
    id: "tQjqhHRh/o",
    description:
      "Compare matrix, working example of a feature: button: change only the words in a picture",
  },
  adapt: {
    defaultMessage: "Adapt",
    id: "rSUqjMKinS",
    description:
      "Compare matrix, working example of a feature: button: rewrite the line in a picture",
  },
  makeLocal: {
    defaultMessage: "Make it local",
    id: "e07v6IfZE3",
    description:
      "Compare matrix, working example of a feature: button: change the line and the picture for the market",
  },
  translateHelp: {
    defaultMessage: "The words change. The picture stays as your designer made it.",
    id: "Zxo/8NKWXl",
    description: "Compare matrix, working example of a feature: explains the button Translate",
  },
  adaptHelp: {
    defaultMessage: "The line is rewritten so it sounds natural there. The picture stays.",
    id: "xtUo4lbkPk",
    description: "Compare matrix, working example of a feature: explains the button Adapt",
  },
  localHelp: {
    defaultMessage: "The line and the scene both belong to the market.",
    id: "WptmGFk5e8",
    description: "Compare matrix, working example of a feature: explains the button Make it local",
  },
  growTitle: {
    defaultMessage: "Where people already look for you",
    id: "iqFbdKfzB9",
    description:
      "Compare matrix, working example of a feature: title of a list of countries with searches",
  },
  growPhrase: {
    defaultMessage: "What they search for",
    id: "Xzlf2IytKc",
    description: "Compare matrix, working example of a feature: column heading",
  },
  growSearches: {
    defaultMessage: "A month",
    id: "YPshKvPC8S",
    description:
      "Compare matrix, working example of a feature: column heading: searches in a month",
  },
  growRank: {
    defaultMessage: "You rank",
    id: "tbDvTX/fZ/",
    description:
      "Compare matrix, working example of a feature: column heading: place in the search results",
  },
  growNotYet: {
    defaultMessage: "Not yet",
    id: "uSC6oKKFz5",
    description:
      "Compare matrix, working example of a feature: the website isn’t in the search results yet",
  },
  growAbout: {
    defaultMessage: "About {count}",
    id: "Udgb2Ha94C",
    description: "Compare matrix, working example of a feature: an estimated number",
  },
  pullTitle: {
    defaultMessage: "Pull request: new billing page",
    id: "otpKCA9doF",
    description: "Compare matrix, working example of a feature: title of a sample pull request",
  },
  pullOne: {
    defaultMessage: "1 comment",
    id: "AJwRyjix57",
    description: "Compare matrix, working example of a feature: label with the number of comments",
  },
  pullClear: {
    defaultMessage: "All clear",
    id: "CEMCnfhhuW",
    description:
      "Compare matrix, working example of a feature: label saying that nothing is left to fix",
  },
  pullProblem: {
    defaultMessage:
      "“Save changes” is written straight into the code, so it will stay English in {count, plural, one {# language} other {all # languages}}.",
    id: "lyVPvQYoe7",
    description: "Compare matrix, working example of a feature: comment from the review bot",
  },
  pullFixed: {
    defaultMessage: "Resolved. “Save changes” is now a string, ready for your languages.",
    id: "RHEetDdPXq",
    description: "Compare matrix, working example of a feature: comment after the fix is applied",
  },
  pullWhen: {
    defaultMessage: "Before it is merged, not after a customer finds it.",
    id: "vGK8MFVtpz",
    description: "Compare matrix, working example of a feature: says when the review happens",
  },
  pullApply: {
    defaultMessage: "Apply the fix",
    id: "FvEgRNewQt",
    description:
      "Compare matrix, working example of a feature: button that applies the suggested change",
  },
  flowTitle: {
    defaultMessage: "New workflow",
    id: "04X61OY/EE",
    description: "Compare matrix, working example of a feature: title of a sample workflow",
  },
  flowPick: {
    defaultMessage: "What should happen",
    id: "lOFlxJ4biM",
    description:
      "Compare matrix, working example of a feature: name of the group of example buttons, for screen readers",
  },
  flowPages: {
    defaultMessage: "New pages in Japanese",
    id: "wIIndLksE4",
    description: "Compare matrix, working example of a feature: button that shows an example",
  },
  flowApp: {
    defaultMessage: "App release in every language",
    id: "V7wBvedOkv",
    description: "Compare matrix, working example of a feature: button that shows an example",
  },
  flowHelp: {
    defaultMessage: "Help centre updates",
    id: "tGhjqsTh3I",
    description: "Compare matrix, working example of a feature: button that shows an example",
  },
  flowPagesText: {
    defaultMessage:
      "When a new page is published, draft it in Japanese, check it against our guideline, and ask Mai to review it.",
    id: "rtoVq8Hdlt",
    description:
      "Compare matrix, working example of a feature: what a person types to build a workflow. Mai is a person",
  },
  flowAppText: {
    defaultMessage:
      "When the app changes on GitHub, draft every language, stop if a check fails, then open a pull request.",
    id: "I91t1j1JMT",
    description:
      "Compare matrix, working example of a feature: what a person types to build a workflow",
  },
  flowHelpText: {
    defaultMessage:
      "When an article changes, update only what changed, and send the result to Slack.",
    id: "IgNoQfa2ZG",
    description:
      "Compare matrix, working example of a feature: what a person types to build a workflow",
  },
  stepNewPage: {
    defaultMessage: "New page",
    id: "WhGPxb8tad",
    description: "Compare matrix, working example of a feature: step of a workflow",
  },
  stepWebsite: {
    defaultMessage: "Website",
    id: "iiPyKbl8so",
    description: "Compare matrix, working example of a feature: where a workflow step happens",
  },
  stepDraft: {
    defaultMessage: "Draft",
    id: "OEosxMaelW",
    description:
      "Compare matrix, working example of a feature: step of a workflow: write a first version",
  },
  stepCheck: {
    defaultMessage: "Check",
    id: "Fr05sbFzHn",
    description: "Compare matrix, working example of a feature: step of a workflow",
  },
  stepGuideline: {
    defaultMessage: "Your guideline",
    id: "fuvQa9q9il",
    description:
      "Compare matrix, working example of a feature: what a workflow step checks against",
  },
  stepReview: {
    defaultMessage: "Review",
    id: "JAl8memfHU",
    description: "Compare matrix, working example of a feature: step of a workflow",
  },
  stepNewStrings: {
    defaultMessage: "New strings",
    id: "RVGxPPlln0",
    description: "Compare matrix, working example of a feature: step of a workflow",
  },
  stepLanguages: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "vDgwi07nA9",
    description:
      "Compare matrix, working example of a feature: which languages a workflow step covers",
  },
  stepStop: {
    defaultMessage: "Stop if it fails",
    id: "8WtId8vHur",
    description: "Compare matrix, working example of a feature: step of a workflow",
  },
  stepChecks: {
    defaultMessage: "Your checks",
    id: "PVUT72ZMS5",
    description: "Compare matrix, working example of a feature: what a workflow step uses",
  },
  stepPull: {
    defaultMessage: "Pull request",
    id: "JHPC/pTSVl",
    description: "Compare matrix, working example of a feature: step of a workflow",
  },
  stepArticle: {
    defaultMessage: "Article changed",
    id: "oTccY8QUkn",
    description: "Compare matrix, working example of a feature: step of a workflow",
  },
  stepHelpCentre: {
    defaultMessage: "Help centre",
    id: "E4ftv3fF/2",
    description: "Compare matrix, working example of a feature: where a workflow step happens",
  },
  stepUpdate: {
    defaultMessage: "Update",
    id: "/ZzBbBEcW8",
    description: "Compare matrix, working example of a feature: step of a workflow",
  },
  stepOnlyChanges: {
    defaultMessage: "Only the changes",
    id: "Kocna3w8fp",
    description: "Compare matrix, working example of a feature: what a workflow step covers",
  },
  stepTell: {
    defaultMessage: "Tell the team",
    id: "WZEi+BOh0E",
    description: "Compare matrix, working example of a feature: step of a workflow",
  },
  payTitle: {
    defaultMessage: "What a 1,000 word job costs",
    id: "Q3gx21WKCY",
    description: "Compare matrix, working example of a feature: title of a price example",
  },
  payLabel: {
    defaultMessage: "How much had to be changed",
    id: "suG1uQ0M/1",
    description:
      "Compare matrix, working example of a feature: label of a slider from 0 to 100 percent",
  },
  payFew: {
    defaultMessage: "A few words",
    id: "koS2nn/JuM",
    description: "Compare matrix, working example of a feature: low end of the slider",
  },
  payRewrite: {
    defaultMessage: "A rewrite",
    id: "bidraydtkb",
    description: "Compare matrix, working example of a feature: high end of the slider",
  },
  payYou: {
    defaultMessage: "You pay",
    id: "x0pH+exWtL",
    description: "Compare matrix, working example of a feature: label of a price",
  },
  payFull: {
    defaultMessage: "Full rate",
    id: "sWA1MVL1Oq",
    description:
      "Compare matrix, working example of a feature: label of the price without a reduction",
  },
});
