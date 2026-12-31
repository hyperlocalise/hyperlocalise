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

/** "1 of 5 seats left". */
export const planLeftMessages = defineMessages({
  seats: {
    defaultMessage: "{left, number} of {limit, plural, one {# seat} other {# seats}} left",
    id: "URovg2sbuj",
    description:
      "Beside a button that uses one: how many seats of the plan are free, such as: 1 of 5 seats left",
  },
  projects: {
    defaultMessage: "{left, number} of {limit, plural, one {# project} other {# projects}} left",
    id: "nAwK4fqqt8",
    description:
      "Beside a button that uses one: how many projects of the plan are free, such as: 1 of 5 projects left",
  },
  automations: {
    defaultMessage:
      "{left, number} of {limit, plural, one {# automation} other {# automations}} left",
    id: "QS7W1ho03l",
    description:
      "Beside a button that uses one: how many automations of the plan are free, such as: 1 of 5 automations left",
  },
  integrations: {
    defaultMessage:
      "{left, number} of {limit, plural, one {# integration} other {# integrations}} left",
    id: "anlzDsh3oZ",
    description:
      "Beside a button that uses one: how many integrations of the plan are free, such as: 1 of 5 integrations left",
  },
  guideline_checks: {
    defaultMessage:
      "{left, number} of {limit, plural, one {# guideline check} other {# guideline checks}} left",
    id: "RqCInSmQ/Y",
    description:
      "Beside a button that uses one: how many guideline checks of the plan are free, such as: 1 of 5 guideline checks left",
  },
});

/** "No seats left on Starter". */
export const planNoneMessages = defineMessages({
  seats: {
    defaultMessage: "No seats left on {plan}",
    id: "cA4Ut+A2cI",
    description:
      "Beside a button that is off, because the plan has no seats left. {plan} is the name of the plan, such as Starter",
  },
  projects: {
    defaultMessage: "No projects left on {plan}",
    id: "YFaxbqcg47",
    description:
      "Beside a button that is off, because the plan has no projects left. {plan} is the name of the plan, such as Starter",
  },
  automations: {
    defaultMessage: "No automations left on {plan}",
    id: "nsSTJYQClJ",
    description:
      "Beside a button that is off, because the plan has no automations left. {plan} is the name of the plan, such as Starter",
  },
  integrations: {
    defaultMessage: "No integrations left on {plan}",
    id: "h3YTlHykif",
    description:
      "Beside a button that is off, because the plan has no integrations left. {plan} is the name of the plan, such as Starter",
  },
  guideline_checks: {
    defaultMessage: "No guideline checks left this week",
    id: "ArbAyn1UuA",
    description: "Beside a button that is off, because the plan has no guideline checks left.",
  },
});

/** "7 seats used, Starter has 5". */
export const planOverMessages = defineMessages({
  seats: {
    defaultMessage: "{used, plural, one {# seat} other {# seats}} used, {plan} has {limit, number}",
    id: "Nl1OmFQaZp",
    description:
      "The workspace uses more seats than its plan has, after it moved to a smaller plan. {plan} is the name of the plan",
  },
  projects: {
    defaultMessage:
      "{used, plural, one {# project} other {# projects}} used, {plan} has {limit, number}",
    id: "1pVgiJxitQ",
    description:
      "The workspace uses more projects than its plan has, after it moved to a smaller plan. {plan} is the name of the plan",
  },
  automations: {
    defaultMessage:
      "{used, plural, one {# automation} other {# automations}} used, {plan} has {limit, number}",
    id: "12PwJRAgDi",
    description:
      "The workspace uses more automations than its plan has, after it moved to a smaller plan. {plan} is the name of the plan",
  },
  integrations: {
    defaultMessage:
      "{used, plural, one {# integration} other {# integrations}} used, {plan} has {limit, number}",
    id: "akkIZtroYl",
    description:
      "The workspace uses more integrations than its plan has, after it moved to a smaller plan. {plan} is the name of the plan",
  },
  guideline_checks: {
    defaultMessage:
      "{used, plural, one {# guideline check} other {# guideline checks}} used, {plan} has {limit, number}",
    id: "y92ZTtYgut",
    description:
      "The workspace uses more guideline checks than its plan has, after it moved to a smaller plan. {plan} is the name of the plan",
  },
});

/** What people can do when the workspace uses more than its plan has. */
export const planOverHelpMessages = defineMessages({
  seats: {
    defaultMessage:
      "Everyone keeps their seat. Remove {over, plural, one {# person} other {# people}} or change the plan to invite someone.",
    id: "r1HJ5Byvce",
    description:
      "Under '7 seats used, Starter has 5'. {over} is how many have to go before one more fits",
  },
  projects: {
    defaultMessage:
      "Your projects stay. Delete {over, plural, one {# project} other {# projects}} or change the plan to create one.",
    id: "2U5Ccgfywr",
    description:
      "Under '7 projects used, Starter has 5'. {over} is how many have to go before one more fits",
  },
  automations: {
    defaultMessage:
      "Your automations stay. Delete {over, plural, one {# automation} other {# automations}} or change the plan to create one.",
    id: "YCaGjRJGqL",
    description:
      "Under '7 automations used, Starter has 5'. {over} is how many have to go before one more fits",
  },
  integrations: {
    defaultMessage:
      "What is connected keeps working. Disconnect {over, plural, one {# integration} other {# integrations}} or change the plan to connect one.",
    id: "40VcWMFH/L",
    description:
      "Under '7 integrations used, Starter has 5'. {over} is how many have to go before one more fits",
  },
  guideline_checks: {
    defaultMessage: "Your guidelines stay. Change the plan to check more.",
    id: "KSQ9FTCO2a",
    description: "Under '30 guideline checks used, Starter has 20'",
  },
});

/** "Growth has unlimited seats." */
export const planNextUnlimitedMessages = defineMessages({
  seats: {
    defaultMessage: "{plan} has unlimited seats.",
    id: "OODs+1cyg6",
    description: "Under 'No seats left on Starter': the next plan has no limit. {plan} is its name",
  },
  projects: {
    defaultMessage: "{plan} has unlimited projects.",
    id: "TI8U2rIrkk",
    description:
      "Under 'No projects left on Starter': the next plan has no limit. {plan} is its name",
  },
  automations: {
    defaultMessage: "{plan} has unlimited automations.",
    id: "NECQB4+l9G",
    description:
      "Under 'No automations left on Starter': the next plan has no limit. {plan} is its name",
  },
  integrations: {
    defaultMessage: "{plan} has unlimited integrations.",
    id: "4N7ygwffLN",
    description:
      "Under 'No integrations left on Starter': the next plan has no limit. {plan} is its name",
  },
  guideline_checks: {
    defaultMessage: "{plan} has unlimited guideline checks.",
    id: "vuPHhR0L4e",
    description:
      "Under 'No guideline checks left on Starter': the next plan has no limit. {plan} is its name",
  },
});

/** "Growth has 20 automations." */
export const planNextMoreMessages = defineMessages({
  seats: {
    defaultMessage: "{plan} has {limit, plural, one {# seat} other {# seats}}.",
    id: "yfMBF0js83",
    description: "Under 'No seats left on Starter': how many the next plan has. {plan} is its name",
  },
  projects: {
    defaultMessage: "{plan} has {limit, plural, one {# project} other {# projects}}.",
    id: "FP1MJ3+e98",
    description:
      "Under 'No projects left on Starter': how many the next plan has. {plan} is its name",
  },
  automations: {
    defaultMessage: "{plan} has {limit, plural, one {# automation} other {# automations}}.",
    id: "q45QqleOP2",
    description:
      "Under 'No automations left on Starter': how many the next plan has. {plan} is its name",
  },
  integrations: {
    defaultMessage: "{plan} has {limit, number}. Or disconnect one.",
    id: "E0JVFWdau6",
    description:
      "Under 'No integrations left on Starter': how many the next plan has. {plan} is its name",
  },
  guideline_checks: {
    defaultMessage:
      "{plan} has {limit, plural, one {# guideline check} other {# guideline checks}} a week.",
    id: "kwNX82JFbB",
    description:
      "Under 'No guideline checks left on Starter': how many the next plan has. {plan} is its name",
  },
});

/** "Integrations come with Starter". */
export const planComesWithMessages = defineMessages({
  seats: {
    defaultMessage: "More seats come with {plan}",
    id: "88Vq4eqgWg",
    description: "The workspace's plan has no seats. {plan} is the smallest plan that has them",
  },
  projects: {
    defaultMessage: "Projects come with {plan}",
    id: "kxiepOxVzT",
    description: "The workspace's plan has no projects. {plan} is the smallest plan that has them",
  },
  automations: {
    defaultMessage: "Automations come with {plan}",
    id: "fE2uj5RP3t",
    description:
      "The workspace's plan has no automations. {plan} is the smallest plan that has them",
  },
  integrations: {
    defaultMessage: "Integrations come with {plan}",
    id: "hiBX+7rFOn",
    description:
      "The workspace's plan has no integrations. {plan} is the smallest plan that has them",
  },
  guideline_checks: {
    defaultMessage: "Guideline checks come with {plan}",
    id: "pE2NbBCBrP",
    description:
      "The workspace's plan has no guideline checks. {plan} is the smallest plan that has them",
  },
});

/** "No integrations on Free". */
export const planNotIncludedMessages = defineMessages({
  seats: {
    defaultMessage: "No seats on {plan}",
    id: "8Edectrh5z",
    description: "The workspace's plan has no seats, and it is not known which plan has them",
  },
  projects: {
    defaultMessage: "No projects on {plan}",
    id: "C0zCmn2SGK",
    description: "The workspace's plan has no projects, and it is not known which plan has them",
  },
  automations: {
    defaultMessage: "No automations on {plan}",
    id: "hiKewjat4+",
    description: "The workspace's plan has no automations, and it is not known which plan has them",
  },
  integrations: {
    defaultMessage: "No integrations on {plan}",
    id: "FuVBCqPUkC",
    description:
      "The workspace's plan has no integrations, and it is not known which plan has them",
  },
  guideline_checks: {
    defaultMessage: "No guideline checks on {plan}",
    id: "7PvOy47yt/",
    description:
      "The workspace's plan has no guideline checks, and it is not known which plan has them",
  },
});

/** "Guidelines come with Starter". */
export const planFeatureMessages = defineMessages({
  ai_features: {
    defaultMessage: "AI comes with {plan}",
    id: "bfw0iisB9u",
    description: "The workspace's plan has no AI. {plan} is the smallest plan that has it",
  },
  guidelines: {
    defaultMessage: "Guidelines come with {plan}",
    id: "z3jK06WxRJ",
    description:
      "The workspace's plan has no guidelines. {plan} is the smallest plan that has them",
  },
  "queries-board": {
    defaultMessage: "Queries come with {plan}",
    id: "XH4pasy93c",
    description: "The workspace's plan has no queries. {plan} is the smallest plan that has them",
  },
  automations: {
    defaultMessage: "Automations come with {plan}",
    id: "fE2uj5RP3t",
    description:
      "The workspace's plan has no automations. {plan} is the smallest plan that has them",
  },
  automation_workflow: {
    defaultMessage: "Workflows come with {plan}",
    id: "b16mJPkpXg",
    description:
      "The workspace's plan has no automation workflows. {plan} is the smallest plan that has them",
  },
  activity_log_export: {
    defaultMessage: "Activity log export comes with {plan}",
    id: "cGge3h4/nM",
    description:
      "The workspace's plan can't export the activity log to a file. {plan} is the smallest plan that can",
  },
});

/** Where it is not known which plan has it. */
export const planFeatureMissingMessages = defineMessages({
  ai_features: {
    defaultMessage: "AI isn’t in your plan",
    id: "4sLL7te5F/",
    description: "The workspace's plan has no AI",
  },
  guidelines: {
    defaultMessage: "Guidelines aren’t in your plan",
    id: "Xq+PboUP6o",
    description: "The workspace's plan has no guidelines",
  },
  "queries-board": {
    defaultMessage: "Queries aren’t in your plan",
    id: "2P/g0oG8Oo",
    description: "The workspace's plan has no queries",
  },
  automations: {
    defaultMessage: "Automations aren’t in your plan",
    id: "FWqb2b5/Va",
    description: "The workspace's plan has no automations",
  },
  automation_workflow: {
    defaultMessage: "Workflows aren’t in your plan",
    id: "nFCFYlVgSd",
    description: "The workspace's plan has no automation workflows",
  },
  activity_log_export: {
    defaultMessage: "Activity log export isn’t in your plan",
    id: "3QH/j3ckxv",
    description: "The workspace's plan can't export the activity log to a file",
  },
});

export const planLimitMessages = defineMessages({
  historyDays: {
    defaultMessage: "Your plan shows the last {days, plural, one {day} other {# days}} of activity",
    id: "ONaLejRY0b",
    description:
      "At the end of a list of what people did, such as the activity log or the history of a string, when there is older activity that the plan doesn't show",
  },
  historyOlder: {
    defaultMessage: "Older activity is kept. A bigger plan shows it.",
    id: "tbvUYxsaeE",
    description: "Under 'Your plan shows the last 7 days of activity'",
  },
  historyKept: {
    defaultMessage: "Older activity is kept.",
    id: "aVjupu8GUZ",
    description:
      "Under 'Your plan shows the last 90 days of activity', for the biggest plan, whose days are in the contract",
  },
  used: {
    defaultMessage: "{used, number} of {limit, number} used",
    id: "6XaVofmls7",
    description: "Read by screen readers for the bar of a plan limit",
  },
  leftShort: {
    defaultMessage: "{left, number} of {limit, number} left",
    id: "e9kz2K+/ci",
    description:
      "In a list of the plan's limits, at the end of the row that names what is counted: 1 of 5 left",
  },
  noneShort: {
    defaultMessage: "None of {limit, number} left",
    id: "2Tl+qsy8LN",
    description: "In a list of the plan's limits, at the end of the row that names what is counted",
  },
  overShort: {
    defaultMessage: "{used, number} of {limit, number} used",
    id: "MmAZf2UTdJ",
    description: "In a list of the plan's limits, when more is used than the plan has: 7 of 5 used",
  },
  notIncludedShort: {
    defaultMessage: "Not in {plan}",
    id: "gTKqt5rplo",
    description:
      "In a list of the plan's limits, for something the plan doesn't have. {plan} is the name of the plan",
  },
  noneIncludedShort: {
    defaultMessage: "Not in your plan",
    id: "/YqHJb7rwg",
    description: "In a list of the plan's limits, for something the plan doesn't have",
  },
  unlimited: {
    defaultMessage: "Unlimited",
    id: "hZFnPqA4fm",
    description: "In a list of the plan's limits, for something without a limit",
  },
  moreOn: {
    defaultMessage: "{count, number} more on {date}.",
    id: "KYSwY1DMBs",
    description: "Under 'No guideline checks left this week': how many there are again on {date}",
  },
  yourPlan: {
    defaultMessage: "Your workspace is on {plan}.",
    id: "2cRNVkZ70d",
    description: "Under 'Guidelines come with Starter': the plan the workspace has now",
  },
  changePlan: {
    defaultMessage: "Change plan",
    id: "q/Ss3ptNlp",
    description: "Button that opens the plans, in place of the one that needs a bigger plan",
  },
  askAdmin: {
    defaultMessage: "Ask an admin",
    id: "YEEpW1U5vg",
    description:
      "Button for people who can't change the workspace's plan: sends a message to those who can",
  },
  asked: {
    defaultMessage:
      "{count, plural, one {{names} was asked {time}.} other {{names} were asked {time}.}}",
    id: "H7YI2w+/4k",
    description:
      "In place of the button 'Ask an admin', after someone pressed it. {names} are the admins, {time} is such as '2 minutes ago', count is how many admins there are",
  },
  justAsked: {
    defaultMessage:
      "{count, plural, one {{names} was just asked.} other {{names} were just asked.}}",
    id: "e9Noba4wqL",
    description:
      "In place of the button 'Ask an admin', right after someone pressed it. {names} are the admins, count is how many there are",
  },
  adminsJustAsked: {
    defaultMessage: "Your admins were just asked.",
    id: "GByMNrphRu",
    description:
      "In place of the button 'Ask an admin', right after someone pressed it, when the admins' names aren't known",
  },
  askedAdmins: {
    defaultMessage: "Your admins were asked {time}.",
    id: "B+bR6JBREX",
    description:
      "In place of the button 'Ask an admin', after someone pressed it, when the admins' names aren't known. {time} is such as '2 minutes ago'",
  },
  andOthers: {
    defaultMessage: "{count, plural, one {# other person} other {# other people}}",
    id: "86gcK2mBnv",
    description:
      "The end of a list of names of admins, after 'and': Mina Chen, Leo Park and 2 other people",
  },
  askFailed: {
    defaultMessage: "Couldn't ask an admin",
    id: "8xfev6mf7W",
    description: "Beside the button 'Ask an admin' when the message was not sent",
  },
  close: {
    defaultMessage: "Close",
    id: "5TczQN+Hj2",
    description: "Button that closes a dialog once an admin was asked to change the plan",
  },
});
