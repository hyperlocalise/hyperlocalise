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

export const choosingPeopleMessages = defineMessages({
  search: {
    defaultMessage: "Search by name or language…",
    id: "BjLjnGYzBs",
    description: "Placeholder of the search over people that work can be given to",
  },
  you: {
    defaultMessage: "{name} (you)",
    id: "LMaVGoRMv0",
    description: "The reader's own name in a list of people that work can be given to",
  },
  assignToMe: {
    defaultMessage: "Assign to me",
    id: "etM1rtsyeF",
    description:
      "Not shown. The reader finds themselves in a list of people by typing any part of this",
  },
  people: {
    defaultMessage: "People",
    id: "WzIwv9Wbbf",
    description: "Heading over people in a list of who work can be given to",
  },
  knowsLanguages: {
    defaultMessage: "Has translated into {languages}",
    id: "flsansthqE",
    description:
      "Heading over the people who have translated or reviewed into the languages of the work. Languages is one or two names, such as German or French",
  },
  knowsManyLanguages: {
    defaultMessage: "Has translated into these languages",
    id: "T39BRsKp6s",
    description:
      "Heading over the people who have translated or reviewed into some of the languages of the work, when there are too many to name",
  },
  nobodyKnows: {
    defaultMessage: "Nobody has translated into {languages} yet",
    id: "JQNudQUjag",
    description:
      "Heading over all people, when none of them has worked in the languages of the work. Languages is one or two names, such as German or French",
  },
  nobodyKnowsMany: {
    defaultMessage: "Nobody has translated into these languages yet",
    id: "NBQacn30iL",
    description:
      "Heading over all people, when none of them has worked in the languages of the work and there are too many to name",
  },
  otherPeople: {
    defaultMessage: "Other people",
    id: "eTGd0I2W4L",
    description: "Heading over the people who have not worked in the languages of the work",
  },
  teams: {
    defaultMessage: "Teams",
    id: "AMu/7yit2A",
    description: "Heading over teams in a list of who work can be given to",
  },
  vendorTeams: {
    defaultMessage: "Vendor teams",
    id: "iIQOe16Rmp",
    description: "Heading over the vendors' teams in a list of who work can be given to",
  },
  teamSize: {
    defaultMessage: "{count, plural, one {# person} other {# people}}",
    id: "3p+WttVmFu",
    description: "Under a team's name in a list of who work can be given to",
  },
  vendorTeamSize: {
    defaultMessage:
      "{count, plural, one {# person, the manager hands it on} other {# people, the manager hands it on}}",
    id: "0AjLUxCrus",
    description:
      "Under a vendor team's name in a list of who a job can be given to: how many people it has, and that its manager gives the job to one of them",
  },
});
