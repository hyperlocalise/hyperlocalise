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
import { defineMessage, type MessageDescriptor } from "@formatjs/intl";

import type {
  MatrixAheadId,
  MatrixExtraId,
  MatrixFeatureId,
  MatrixGroupId,
  MatrixNoteKey,
  MatrixVoiceRole,
} from "./compare-matrix-data";

type NamedCopy = { name: MessageDescriptor; description: MessageDescriptor };

export const matrixGroupCopy: Record<
  MatrixGroupId | "ahead",
  { name: MessageDescriptor; lead?: MessageDescriptor }
> = {
  grow: {
    name: defineMessage({
      defaultMessage: "Find where to grow",
      id: "L6c08IPF7U",
      description: "Compare matrix: name of a group of features, written as what a team does",
    }),
    lead: defineMessage({
      defaultMessage:
        "The others begin once you have decided where to go. This is the step before.",
      id: "fv2rlmshIU",
      description: "Compare matrix: one sentence beside the name of the group “Find where to grow”",
    }),
  },
  context: {
    name: defineMessage({
      defaultMessage: "Give everyone the context",
      id: "oALkL4iFtl",
      description: "Compare matrix: name of a group of features, written as what a team does",
    }),
  },
  editor: {
    name: defineMessage({
      defaultMessage: "Work in the editor all day",
      id: "YBznDLfpHC",
      description: "Compare matrix: name of a group of features, written as what a team does",
    }),
  },
  quality: {
    name: defineMessage({
      defaultMessage: "Trust what ships",
      id: "nnk8JDQUW6",
      description: "Compare matrix: name of a group of features, written as what a team does",
    }),
  },
  creative: {
    name: defineMessage({
      defaultMessage: "Localise pictures and video",
      id: "rwvdv8vB39",
      description: "Compare matrix: name of a group of features, written as what a team does",
    }),
    lead: defineMessage({
      defaultMessage: "Your ads and videos travel too, not only the words in your app.",
      id: "+3b0di+Rui",
      description:
        "Compare matrix: one sentence beside the name of the group “Localise pictures and video”",
    }),
  },
  agents: {
    name: defineMessage({
      defaultMessage: "Let agents carry the work",
      id: "7orufh6Cqm",
      description: "Compare matrix: name of a group of features, written as what a team does",
    }),
    lead: defineMessage({
      defaultMessage: "People decide. Agents do the steps in between.",
      id: "2D1OYHCqcZ",
      description:
        "Compare matrix: one sentence beside the name of the group “Let agents carry the work”",
    }),
  },
  cost: {
    name: defineMessage({
      defaultMessage: "Know what it costs",
      id: "E7yjAcotqN",
      description: "Compare matrix: name of a group of features, written as what a team does",
    }),
    lead: defineMessage({
      defaultMessage: "Numbers you can take to finance.",
      id: "c7GnZHLujz",
      description: "Compare matrix: one sentence beside the name of the group “Know what it costs”",
    }),
  },
  basics: {
    name: defineMessage({
      defaultMessage: "The basics",
      id: "gK/7Cg107w",
      description:
        "Compare matrix: name of the group of features that nearly every localization platform has",
    }),
    lead: defineMessage({
      defaultMessage:
        "Nearly every platform does these, and so do we. They are in the order a project needs them.",
      id: "z5hyGqe5OA",
      description: "Compare matrix: one sentence beside the name of the group “The basics”",
    }),
  },
  ahead: {
    name: defineMessage({
      defaultMessage: "Where they are ahead",
      id: "0mLoGfFnyI",
      description:
        "Compare matrix: name of the group of features that other platforms have and Hyperlocalise does not",
    }),
    lead: defineMessage({
      defaultMessage: "If one of these decides it for you, we would rather you know today.",
      id: "v2UezpTUNc",
      description:
        "Compare matrix: sentence beside the group of features that other platforms have and Hyperlocalise does not",
    }),
  },
};

export const matrixFeatureCopy: Record<MatrixFeatureId, NamedCopy> = {
  seo: {
    name: defineMessage({
      defaultMessage: "Search demand and rankings in each market",
      id: "eQ+KROJ6Qa",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "See what people in a country search for, in their own words, and where you rank for it. Turned on for each workspace on request.",
      id: "j+ni2Ko74a",
      description:
        "Compare matrix: what the feature “Search demand and rankings in each market” does in Hyperlocalise",
    }),
  },
  audit: {
    name: defineMessage({
      defaultMessage: "Check any website from its address",
      id: "iaYAIolBWP",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Enter an address and get a list of what visitors from another market will stumble on. Free, no account needed.",
      id: "1ktHhHJ0nE",
      description:
        "Compare matrix: what the feature “Check any website from its address” does in Hyperlocalise",
    }),
  },
  hyperlab: {
    name: defineMessage({
      defaultMessage: "Try two wordings on real visitors",
      id: "m0zjjPCGh+",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Show two versions to visitors in one market. Results show up in the analytics you already use.",
      id: "nGjOzdCAMn",
      description:
        "Compare matrix: what the feature “Try two wordings on real visitors” does in Hyperlocalise",
    }),
  },
  agentq: {
    name: defineMessage({
      defaultMessage: "An agent answers questions in the thread",
      id: "6Z0FOrf1E1",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Ask where a word appears. The agent reads your code and your guidelines, and answers in the same thread.",
      id: "kNoFYtT2Wx",
      description:
        "Compare matrix: what the feature “An agent answers questions in the thread” does in Hyperlocalise",
    }),
  },
  findcode: {
    name: defineMessage({
      defaultMessage: "Find where the code uses a string",
      id: "2FdVD5tPDE",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "One click shows the file, the component and the lines around it.",
      id: "QxKxXw1fh9",
      description:
        "Compare matrix: what the feature “Find where the code uses a string” does in Hyperlocalise",
    }),
  },
  alllang: {
    name: defineMessage({
      defaultMessage: "Ask once, answer for every language",
      id: "dxQ6B86Iha",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "One answer reaches everyone who works on that string, in all languages.",
      id: "mBouR8p/fd",
      description:
        "Compare matrix: what the feature “Ask once, answer for every language” does in Hyperlocalise",
    }),
  },
  notes: {
    name: defineMessage({
      defaultMessage: "Context note on every row of the list",
      id: "odQ7KDac+s",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Read the note without opening the string.",
      id: "J0sSIM/yMJ",
      description:
        "Compare matrix: what the feature “Context note on every row of the list” does in Hyperlocalise",
    }),
  },
  shots: {
    name: defineMessage({
      defaultMessage: "Screenshots matched to strings",
      id: "Mc96/E7FeW",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Upload a screen and its strings are found for you.",
      id: "aOEBmHBIh+",
      description:
        "Compare matrix: what the feature “Screenshots matched to strings” does in Hyperlocalise",
    }),
  },
  live: {
    name: defineMessage({
      defaultMessage: "See each other’s work as it happens",
      id: "XBckxQxZPk",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Two people on one file see who is where, and text arrives while it is typed.",
      id: "sADMGqEo1Z",
      description:
        "Compare matrix: what the feature “See each other’s work as it happens” does in Hyperlocalise",
    }),
  },
  offline: {
    name: defineMessage({
      defaultMessage: "Keep working without internet",
      id: "R5lFO+W3QQ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "The Mac app keeps your work and sends it when you are back. Being released workspace by workspace.",
      id: "/JgH277WeW",
      description:
        "Compare matrix: what the feature “Keep working without internet” does in Hyperlocalise",
    }),
  },
  dictate: {
    name: defineMessage({
      defaultMessage: "Speak instead of typing",
      id: "/OCvhrFd1F",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Dictate in the target language. Your glossary helps it spell names right.",
      id: "UZ6Me264oY",
      description:
        "Compare matrix: what the feature “Speak instead of typing” does in Hyperlocalise",
    }),
  },
  or: {
    name: defineMessage({
      defaultMessage: "Filters that match any, not only all",
      id: "9tgtSeWYeb",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Show strings that are unreviewed or have a QA issue, in one list.",
      id: "gU3UDghLQY",
      description:
        "Compare matrix: what the feature “Filters that match any, not only all” does in Hyperlocalise",
    }),
  },
  grammar: {
    name: defineMessage({
      defaultMessage: "Grammar mistakes while you type",
      id: "8870k1W1kt",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "AI reads the open string a moment after you stop, says which rule it breaks and suggests a fix.",
      id: "NOuVxwhr/7",
      description:
        "Compare matrix: what the feature “Grammar mistakes while you type” does in Hyperlocalise",
    }),
  },
  cjk: {
    name: defineMessage({
      defaultMessage: "Spelling in Chinese and Japanese",
      id: "LvtzFjKg4V",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Catches the wrong character, not only the missing one.",
      id: "H2B/QZKw8r",
      description:
        "Compare matrix: what the feature “Spelling in Chinese and Japanese” does in Hyperlocalise",
    }),
  },
  nextqa: {
    name: defineMessage({
      defaultMessage: "Jump to the next QA issue by keyboard",
      id: "NWsQ1G+gm2",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "One shortcut from problem to problem.",
      id: "TV0tufxQQ2",
      description:
        "Compare matrix: what the feature “Jump to the next QA issue by keyboard” does in Hyperlocalise",
    }),
  },
  textsize: {
    name: defineMessage({
      defaultMessage: "Larger text, on every computer",
      id: "Fa+JSAXkuv",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "From 100% to 200%. It follows your account.",
      id: "K6dOrvWVap",
      description:
        "Compare matrix: what the feature “Larger text, on every computer” does in Hyperlocalise",
    }),
  },
  ignore: {
    name: defineMessage({
      defaultMessage: "Ignore a QA issue, with a reason",
      id: "loCrG1+oyl",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Say why it is fine. It stays quiet until the text changes.",
      id: "6xXPeTP95G",
      description:
        "Compare matrix: what the feature “Ignore a QA issue, with a reason” does in Hyperlocalise",
    }),
  },
  guideline: {
    name: defineMessage({
      defaultMessage: "Check against your own guideline",
      id: "iCbEKyuYwH",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "AI reads your tone and style guide and flags what breaks it.",
      id: "JyRqlh055o",
      description:
        "Compare matrix: what the feature “Check against your own guideline” does in Hyperlocalise",
    }),
  },
  owncheck: {
    name: defineMessage({
      defaultMessage: "Write your own check",
      id: "2MZAEu7pul",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Must contain, must not contain, or a pattern. No code needed.",
      id: "78J6Mh36t7",
      description: "Compare matrix: what the feature “Write your own check” does in Hyperlocalise",
    }),
  },
  score: {
    name: defineMessage({
      defaultMessage: "AI quality score",
      id: "eeN//SMvLf",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "An estimate for every string, so people read the risky ones first.",
      id: "71bM8vxz7r",
      description: "Compare matrix: what the feature “AI quality score” does in Hyperlocalise",
    }),
  },
  permarket: {
    name: defineMessage({
      defaultMessage: "Translate, adapt or make it local",
      id: "VlCj6VTYNX",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Choose per market how far a picture should change, from the words alone to the whole scene. In the Mac app.",
      id: "372NItNRmM",
      description:
        "Compare matrix: what the feature “Translate, adapt or make it local” does in Hyperlocalise",
    }),
  },
  imgtext: {
    name: defineMessage({
      defaultMessage: "Change the words in a picture, keep the design",
      id: "DRkgpCMyoI",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The layout, font and colours stay. Only the words change. In the Mac app.",
      id: "MrdKUhJ/Ek",
      description:
        "Compare matrix: what the feature “Change the words in a picture, keep the design” does in Hyperlocalise",
    }),
  },
  vidtext: {
    name: defineMessage({
      defaultMessage: "Words on screen in a video",
      id: "fqCZGFwt2B",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Titles and captions inside the picture change language too. In the Mac app.",
      id: "/CBmTvInEK",
      description:
        "Compare matrix: what the feature “Words on screen in a video” does in Hyperlocalise",
    }),
  },
  lips: {
    name: defineMessage({
      defaultMessage: "Dub a video and match the lips",
      id: "O83gWdNqq/",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A new voice, with the mouth moving to it. In the Mac app.",
      id: "vYIKvLPqRr",
      description:
        "Compare matrix: what the feature “Dub a video and match the lips” does in Hyperlocalise",
    }),
  },
  lottie: {
    name: defineMessage({
      defaultMessage: "Words inside Lottie animations",
      id: "aT71TkgT7y",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Upload the animation, get it back in every language.",
      id: "ENsBCin9sM",
      description:
        "Compare matrix: what the feature “Words inside Lottie animations” does in Hyperlocalise",
    }),
  },
  prbot: {
    name: defineMessage({
      defaultMessage: "A reviewer for language in pull requests",
      id: "KwXAs1ANpo",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Comments on hard-coded text and broken placeholders before the code is merged.",
      id: "8oIayFi5mp",
      description:
        "Compare matrix: what the feature “A reviewer for language in pull requests” does in Hyperlocalise",
    }),
  },
  describe: {
    name: defineMessage({
      defaultMessage: "Build a workflow by describing it",
      id: "OTULdDb4Xw",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Write what should happen. The steps appear, ready to change.",
      id: "3Z0iecuXr7",
      description:
        "Compare matrix: what the feature “Build a workflow by describing it” does in Hyperlocalise",
    }),
  },
  ownagent: {
    name: defineMessage({
      defaultMessage: "Bring your own Claude Code, Codex or Cursor",
      id: "5Ww4zq/yzo",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The Mac app works with the agent you already pay for.",
      id: "JZGKliKNNb",
      description:
        "Compare matrix: what the feature “Bring your own Claude Code, Codex or Cursor” does in Hyperlocalise",
    }),
  },
  email: {
    name: defineMessage({
      defaultMessage: "Email a file, get it back localised",
      id: "7nUhGnnTAt",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "For the colleague who will never open another tool.",
      id: "8ui820mlcQ",
      description:
        "Compare matrix: what the feature “Email a file, get it back localised” does in Hyperlocalise",
    }),
  },
  mcp: {
    name: defineMessage({
      defaultMessage: "Works from your AI assistant (MCP)",
      id: "zAXnBU6ZTZ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Ask for strings, jobs and terms from the assistant you use.",
      id: "NBqTrsybWj",
      description:
        "Compare matrix: what the feature “Works from your AI assistant (MCP)” does in Hyperlocalise",
    }),
  },
  slack: {
    name: defineMessage({
      defaultMessage: "An agent in Slack",
      id: "CyNigU5HNl",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Ask for work and get it back in the channel.",
      id: "VLpsWKX/US",
      description: "Compare matrix: what the feature “An agent in Slack” does in Hyperlocalise",
    }),
  },
  postedit: {
    name: defineMessage({
      defaultMessage: "Pay by how much was changed",
      id: "SE0tL0NyIP",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A light touch costs less than a rewrite. You set the shares.",
      id: "CasxVamY69",
      description:
        "Compare matrix: what the feature “Pay by how much was changed” does in Hyperlocalise",
    }),
  },
  budget: {
    name: defineMessage({
      defaultMessage: "A budget that runs down as work is done",
      id: "cujw+t4r/X",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "See what is spent and what is still to come.",
      id: "MNQJpYxrjJ",
      description:
        "Compare matrix: what the feature “A budget that runs down as work is done” does in Hyperlocalise",
    }),
  },
  aicost: {
    name: defineMessage({
      defaultMessage: "What AI will cost, before it runs",
      id: "LMJ+qo0E8C",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The estimate sits beside the button.",
      id: "3mn53lUu+S",
      description:
        "Compare matrix: what the feature “What AI will cost, before it runs” does in Hyperlocalise",
    }),
  },
  evals: {
    name: defineMessage({
      defaultMessage: "Compare two AI models on your own work",
      id: "mRJWdSptSr",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Test them on text your team has already approved.",
      id: "xnPXJDuado",
      description:
        "Compare matrix: what the feature “Compare two AI models on your own work” does in Hyperlocalise",
    }),
  },
  roles: {
    name: defineMessage({
      defaultMessage: "Roles for each person",
      id: "eOOVkjW/K2",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Developers, translators, reviewers and managers each see and do what their role allows.",
      id: "CeeHG4Efzm",
      description:
        "Compare matrix: what the feature \u201cRoles for each person\u201d does in Hyperlocalise",
    }),
  },
  signin: {
    name: defineMessage({
      defaultMessage: "Company sign-in",
      id: "3OK+0l0Toa",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "People sign in with their work account, through SAML or OpenID Connect. On the Enterprise plan.",
      id: "7Ocsd5OU4I",
      description:
        "Compare matrix: what the feature \u201cCompany sign-in\u201d does in Hyperlocalise",
    }),
  },
  formats: {
    name: defineMessage({
      defaultMessage: "The file formats you already use",
      id: "pJYjXBSe+g",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "App strings, catalogs and documents, such as JSON, XLIFF and Word. Each one comes back in its own format.",
      id: "pnd3i3DaB4",
      description:
        "Compare matrix: what the feature \u201cThe file formats you already use\u201d does in Hyperlocalise",
    }),
  },
  tasks: {
    name: defineMessage({
      defaultMessage: "Give work to people",
      id: "ijI/QpnNML",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Assign files and languages to someone, with a due date. They are told, and it waits in their list.",
      id: "jyDSYp6+a4",
      description:
        "Compare matrix: what the feature \u201cGive work to people\u201d does in Hyperlocalise",
    }),
  },
  second: {
    name: defineMessage({
      defaultMessage: "A second person reviews",
      id: "W4+sg+XKkV",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "One person translates and another reviews. You can stop people from reviewing their own work.",
      id: "+0PEfmlYQh",
      description:
        "Compare matrix: what the feature \u201cA second person reviews\u201d does in Hyperlocalise",
    }),
  },
  prefill: {
    name: defineMessage({
      defaultMessage: "Translate a whole file automatically",
      id: "VqnJ30L+dQ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Your translation memory fills what it knows first, then AI translates the rest.",
      id: "r2Cufpgm8r",
      description:
        "Compare matrix: what the feature \u201cTranslate a whole file automatically\u201d does in Hyperlocalise",
    }),
  },
  engines: {
    name: defineMessage({
      defaultMessage: "Bring your own translation engine",
      id: "EWauHq79d1",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Connect your own account with OpenAI, Anthropic, Google Gemini, DeepL or Google Translate.",
      id: "rSif7W/5gF",
      description:
        "Compare matrix: what the feature \u201cBring your own translation engine\u201d does in Hyperlocalise",
    }),
  },
  search: {
    name: defineMessage({
      defaultMessage: "Search and filter strings",
      id: "JbRmVUrY8S",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Find strings by their words, key, status, comments and more.",
      id: "oBChO5mmbq",
      description:
        "Compare matrix: what the feature \u201cSearch and filter strings\u201d does in Hyperlocalise",
    }),
  },
  replace: {
    name: defineMessage({
      defaultMessage: "Find and replace",
      id: "PtRrCDhG8b",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Change a word in every translation that has it, and see each change before you make it.",
      id: "N6pbHTHJKi",
      description:
        "Compare matrix: what the feature \u201cFind and replace\u201d does in Hyperlocalise",
    }),
  },
  history: {
    name: defineMessage({
      defaultMessage: "Go back to an older version",
      id: "BAF9h1bMJQ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Every string keeps its earlier versions, with who wrote each one.",
      id: "WPDSXh5YD/",
      description:
        "Compare matrix: what the feature \u201cGo back to an older version\u201d does in Hyperlocalise",
    }),
  },
  limit: {
    name: defineMessage({
      defaultMessage: "Character limits",
      id: "qeYakO/zVF",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Set how long a text may be. The editor won’t save a longer one unless you allow it.",
      id: "JHJp5GupUf",
      description:
        "Compare matrix: what the feature \u201cCharacter limits\u201d does in Hyperlocalise",
    }),
  },
  comments: {
    name: defineMessage({
      defaultMessage: "Comments on a string",
      id: "8r6foB9aq4",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Write beside the string and mention the person who can help.",
      id: "VuqvxvsHBc",
      description:
        "Compare matrix: what the feature \u201cComments on a string\u201d does in Hyperlocalise",
    }),
  },
  qa: {
    name: defineMessage({
      defaultMessage: "Automatic QA checks",
      id: "0D9k0s1Agg",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Missing placeholders, wrong numbers, broken tags and more are caught before they ship.",
      id: "1j/6/YtX0H",
      description:
        "Compare matrix: what the feature \u201cAutomatic QA checks\u201d does in Hyperlocalise",
    }),
  },
  glossary: {
    name: defineMessage({
      defaultMessage: "Glossary",
      id: "iEgUhD3xkv",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Your brand and product terms in every language. AI follows them, people see them, and QA checks them.",
      id: "eH7JEutQsx",
      description: "Compare matrix: what the feature \u201cGlossary\u201d does in Hyperlocalise",
    }),
  },
  memory: {
    name: defineMessage({
      defaultMessage: "Translation memory",
      id: "ZusVPLLmee",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "What your team approved once is offered again, exact or close, so that nobody translates it twice.",
      id: "V+QOo3ejpL",
      description:
        "Compare matrix: what the feature \u201cTranslation memory\u201d does in Hyperlocalise",
    }),
  },
  takeout: {
    name: defineMessage({
      defaultMessage: "Take your memory with you",
      id: "nKGfG7SZPG",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Import and export your translation memory as TMX, so that it is never stuck in one platform.",
      id: "xkjW3ovECX",
      description:
        "Compare matrix: what the feature \u201cTake your memory with you\u201d does in Hyperlocalise",
    }),
  },
  xliff: {
    name: defineMessage({
      defaultMessage: "Hand work to another CAT tool",
      id: "STyTVmwF6N",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Download a file as XLIFF, work on it elsewhere, and bring it back.",
      id: "poas1lp2Bf",
      description:
        "Compare matrix: what the feature \u201cHand work to another CAT tool\u201d does in Hyperlocalise",
    }),
  },
  github: {
    name: defineMessage({
      defaultMessage: "GitHub sync",
      id: "trdOlru3po",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A push brings in new text, and translations come back as a pull request.",
      id: "OqQzlHMEmO",
      description: "Compare matrix: what the feature \u201cGitHub sync\u201d does in Hyperlocalise",
    }),
  },
  figma: {
    name: defineMessage({
      defaultMessage: "Figma plugin",
      id: "+SPxLqEz7T",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Send text from a design, and put the translations back in it.",
      id: "F5NuH4tzDl",
      description:
        "Compare matrix: what the feature \u201cFigma plugin\u201d does in Hyperlocalise",
    }),
  },
  api: {
    name: defineMessage({
      defaultMessage: "API",
      id: "e2KWKdw0AK",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Upload files, start work and download translations from your own code.",
      id: "npLyjWOQSn",
      description: "Compare matrix: what the feature \u201cAPI\u201d does in Hyperlocalise",
    }),
  },
  webhooks: {
    name: defineMessage({
      defaultMessage: "Webhooks",
      id: "kqM2K74SkK",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Your own systems hear about it when a job, a file or a translation changes.",
      id: "KcWuyAtPAy",
      description: "Compare matrix: what the feature \u201cWebhooks\u201d does in Hyperlocalise",
    }),
  },
  wordcount: {
    name: defineMessage({
      defaultMessage: "Word counts by memory match",
      id: "xiVjFSYRM0",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "See how many words are new, close or already translated, for each language and project.",
      id: "0oEntnK4g+",
      description:
        "Compare matrix: what the feature \u201cWord counts by memory match\u201d does in Hyperlocalise",
    }),
  },
};

export const matrixAheadCopy: Record<MatrixAheadId, NamedCopy> = {
  order: {
    name: defineMessage({
      defaultMessage: "Order human translation inside the product",
      id: "4Huk+t5+RZ",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Bring your own language team or agency. Both can work in Hyperlocalise.",
      id: "SF6ku5fTfy",
      description:
        "Compare matrix: what Hyperlocalise has instead of “Order human translation inside the product”",
    }),
  },
  dataRegion: {
    name: defineMessage({
      defaultMessage: "Choose the region where your data is kept",
      id: "IzQa6Joy4R",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Not offered today.",
      id: "ThCTHTkip4",
      description:
        "Compare matrix: what Hyperlocalise has instead of “Choose the region where your data is kept”",
    }),
  },
  liveWebsite: {
    name: defineMessage({
      defaultMessage: "Edit on top of the live website",
      id: "Kn0yi54Mor",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "You see the page beside the text, but you don’t edit on the site itself.",
      id: "mzB55fINw9",
      description:
        "Compare matrix: what Hyperlocalise has instead of “Edit on top of the live website”",
    }),
  },
  mobileKits: {
    name: defineMessage({
      defaultMessage: "Mobile kits for iOS and Android",
      id: "8O2KYkVS38",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Updates over the air for JavaScript. Native kits are not there yet.",
      id: "EPhjgiY1lm",
      description:
        "Compare matrix: what Hyperlocalise has instead of “Mobile kits for iOS and Android”",
    }),
  },
  ownServers: {
    name: defineMessage({
      defaultMessage: "Run it on your own servers",
      id: "7DsN+KWhS3",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Cloud only.",
      id: "LzDel2tA1a",
      description: "Compare matrix: what Hyperlocalise has instead of “Run it on your own servers”",
    }),
  },
  clientPortal: {
    name: defineMessage({
      defaultMessage: "A portal for your clients",
      id: "t7tUwLME5O",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Made for agencies. We build for the company that owns the words.",
      id: "+UHVsODdSQ",
      description: "Compare matrix: what Hyperlocalise has instead of “A portal for your clients”",
    }),
  },
  appStore: {
    name: defineMessage({
      defaultMessage: "A public app store",
      id: "zvJYOjBsJ5",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Integrations are built in, and there is an API for the rest.",
      id: "B72chnm9Ny",
      description: "Compare matrix: what Hyperlocalise has instead of “A public app store”",
    }),
  },
  ownShortcuts: {
    name: defineMessage({
      defaultMessage: "Change every keyboard shortcut",
      id: "IAk/YpYwrY",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Shortcuts are fixed for now.",
      id: "VKtp8Rq3Gs",
      description:
        "Compare matrix: what Hyperlocalise has instead of “Change every keyboard shortcut”",
    }),
  },
};

export const matrixExtraCopy: Record<MatrixExtraId, NamedCopy> = {
  why: {
    name: defineMessage({
      defaultMessage: "See why AI wrote it",
      id: "uOPfppwUxT",
      description: "Compare matrix: name of a feature, shown as the answer to a visitor’s question",
    }),
    description: defineMessage({
      defaultMessage:
        "The terms, earlier work and context it used are marked on the words themselves.",
      id: "bmz0fr79Z1",
      description:
        "Compare matrix: what the feature “See why AI wrote it” does, shown as the answer to a visitor’s question",
    }),
  },
  docs: {
    name: defineMessage({
      defaultMessage: "Drop in a PDF or a PowerPoint",
      id: "uLDR0NVcsG",
      description: "Compare matrix: name of a feature, shown as the answer to a visitor’s question",
    }),
    description: defineMessage({
      defaultMessage:
        "Each text block becomes a string beside a preview of the page. Scanned pages work too.",
      id: "WA803NxcYG",
      description:
        "Compare matrix: what the feature “Drop in a PDF or a PowerPoint” does, shown as the answer to a visitor’s question",
    }),
  },
  threads: {
    name: defineMessage({
      defaultMessage: "Questions that don’t get missed",
      id: "sP5eaxahml",
      description: "Compare matrix: name of a feature, shown as the answer to a visitor’s question",
    }),
    description: defineMessage({
      defaultMessage:
        "A question stays open on its string and in your Inbox until somebody answers it.",
      id: "9sKR+hDGAV",
      description:
        "Compare matrix: what the feature “Questions that don’t get missed” does, shown as the answer to a visitor’s question",
    }),
  },
  addlang: {
    name: defineMessage({
      defaultMessage: "Add a language at any time",
      id: "JtX+syCEKR",
      description: "Compare matrix: name of a feature, shown as the answer to a visitor’s question",
    }),
    description: defineMessage({
      defaultMessage: "Open the project’s settings and choose it. The work you have stays.",
      id: "WLXCmFLMVR",
      description:
        "Compare matrix: what the feature “Add a language at any time” does, shown as the answer to a visitor’s question",
    }),
  },
};

export const matrixNoteCopy: Record<MatrixNoteKey, MessageDescriptor> = {
  blogGuide: defineMessage({
    defaultMessage: "A guide on its blog, with Ahrefs.",
    id: "LnExRR14O1",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
  storeApp: defineMessage({
    defaultMessage: "Through an app from its store.",
    id: "wdbfBCvJ35",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
  requestedApril2024: defineMessage({
    defaultMessage: "Requested by users, April 2024.",
    id: "bdOGkFpZZR",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
  requestedJuly2025: defineMessage({
    defaultMessage: "Requested by users, July 2025.",
    id: "qTDVvnLF8Y",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
  nineSourceLanguages: defineMessage({
    defaultMessage: "Reads text in nine source languages only.",
    id: "UUqM2+yMoB",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
  concurrentWorkflow: defineMessage({
    defaultMessage: "When concurrent editing is turned on in the workflow.",
    id: "OVkir7s4Io",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
  exportOverwrites: defineMessage({
    defaultMessage: "Through an exported file. Uploading it overwrites what is there.",
    id: "UsvJH3K/g/",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
  exportWithoutMemory: defineMessage({
    defaultMessage: "Through an exported file, without memory, glossary, issues or checks.",
    id: "TMVOYh0GhL",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
  requested: defineMessage({
    defaultMessage: "Requested by users.",
    id: "ii+TBv7NHR",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
  javascriptCode: defineMessage({
    defaultMessage: "Each check is written as JavaScript code.",
    id: "8ehSievtrw",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
  dubbingOnly: defineMessage({
    defaultMessage: "Dubbing, yes. Matching lips was not found.",
    id: "AKJQIje5y0",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
  notifications: defineMessage({
    defaultMessage: "Notifications.",
    id: "aksXccDp4T",
    description: "Compare matrix: short remark on how another platform covers a feature",
  }),
};

export const matrixVoiceRoleCopy: Record<MatrixVoiceRole, MessageDescriptor> = {
  translator: defineMessage({
    defaultMessage: "Translator",
    id: "eeVHiCD7KP",
    description: "Compare matrix: who wrote a quoted review or request about another platform",
  }),
  reviewer: defineMessage({
    defaultMessage: "Reviewer",
    id: "COnN4rcNSR",
    description: "Compare matrix: who wrote a quoted review or request about another platform",
  }),
  seniorExpert: defineMessage({
    defaultMessage: "Senior expert",
    id: "RHCha0GnL5",
    description: "Compare matrix: who wrote a quoted review or request about another platform",
  }),
  featureRequest: defineMessage({
    defaultMessage: "Feature request",
    id: "hEJG269H5X",
    description: "Compare matrix: who wrote a quoted review or request about another platform",
  }),
  linguist: defineMessage({
    defaultMessage: "Linguist",
    id: "SF2XFPMESm",
    description: "Compare matrix: who wrote a quoted review or request about another platform",
  }),
  productLead: defineMessage({
    defaultMessage: "Product lead",
    id: "VDVpYzFp4S",
    description: "Compare matrix: who wrote a quoted review or request about another platform",
  }),
  smallCompanyReviewer: defineMessage({
    defaultMessage: "Reviewer at a small company",
    id: "iaLm7GBP33",
    description: "Compare matrix: who wrote a quoted review or request about another platform",
  }),
};

/** Words around the matrix on the compare pages. */
export const matrixPageCopy = {
  indexHeading: defineMessage({
    defaultMessage: "Now look at all of it",
    id: "PafFmtD0pV",
    description:
      "Compare matrix: heading above the full table on the compare index, after quotes fell into a small one",
  }),
  indexLead: defineMessage({
    defaultMessage:
      "{features} things your team needs, {platforms} other platforms, the basics that everyone has, and the places where they are ahead of us. The marked cells are where somebody asked.",
    id: "5uaSJlMHFn",
    description:
      "Compare matrix: intro above the full table on the compare index. {features} and {platforms} are numbers above 5",
  }),
  platformHeading: defineMessage({
    defaultMessage: "{competitor} and Hyperlocalise, feature by feature",
    id: "PZ0eJdq1Lf",
    description:
      "Compare matrix: heading above the full table on a compare page. {competitor} is the other product",
  }),
  platformLead: defineMessage({
    defaultMessage:
      "Ask for what you need, or open a row for the evidence. The other platforms are beside it, and the places where they are ahead of us are at the end.",
    id: "EKh7vs0ORJ",
    description: "Compare matrix: intro above the full table on a compare page",
  }),
  label: defineMessage({
    defaultMessage: "Features of Hyperlocalise and other products",
    id: "tOE2TGAnNS",
    description: "Compare matrix: name of the full table, for screen readers",
  }),
  methodHeading: defineMessage({
    defaultMessage: "How we compared",
    id: "T452lMpB7n",
    description: "Compare matrix: heading above the notes on how the comparison was made",
  }),
  methodSourcesTitle: defineMessage({
    defaultMessage: "Their own words",
    id: "+Lxd34FK+h",
    description: "Compare matrix: title of a note on how the comparison was made",
  }),
  methodSources: defineMessage({
    defaultMessage:
      "We read the public documentation of every platform in {date}. Where we found a feature, the row links to the page.",
    id: "ZWfGfD+ktr",
    description: "Compare matrix: how the comparison was made. {date} is a month and year",
  }),
  methodNotFoundTitle: defineMessage({
    defaultMessage: "“Not found” is not “no”",
    id: "gphyIWS2e9",
    description: "Compare matrix: title of a note on how the comparison was made",
  }),
  methodNotFound: defineMessage({
    defaultMessage:
      "It means we looked and did not find it in their documentation. If we missed something, send us the page and we will correct it.",
    id: "oLOeR1dBZk",
    description: "Compare matrix: how the comparison was made",
  }),
  methodVoicesTitle: defineMessage({
    defaultMessage: "One quote is one person",
    id: "CIStcRhEYa",
    description: "Compare matrix: title of a note on how the comparison was made",
  }),
  methodVoices: defineMessage({
    defaultMessage:
      "They come from public reviews and request boards, with a link to each. Some may have been answered since.",
    id: "9golO37tk+",
    description: "Compare matrix: how the comparison was made",
  }),
  methodContact: defineMessage({
    defaultMessage: "Send us a correction",
    id: "WI46q5Ckr6",
    description:
      "Compare matrix: link to the contact page under the notes on how the comparison was made",
  }),
  pagesHeading: defineMessage({
    defaultMessage: "One platform at a time",
    id: "z+cL6Vs0zj",
    description: "Compare matrix: heading above the links to each compare page",
  }),
};
