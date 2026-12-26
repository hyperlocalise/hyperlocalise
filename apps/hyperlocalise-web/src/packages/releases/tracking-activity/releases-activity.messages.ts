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
"use client";

import { defineMessages } from "react-intl";

export const releasesActivityMessages = defineMessages({
  activityEmptyTitle: {
    defaultMessage: "No release activity yet",
    id: "DqKaV8mPZn",
    description: "First-use title on the Releases page activity tab",
  },
  activityEmptyDescription: {
    defaultMessage: "Creating, releasing, moving and revoking distributions will show up here.",
    id: "Y3wCvMEa1j",
    description: "First-use guidance on the Releases page activity tab",
  },
  activityCreated: {
    defaultMessage: "{name} was created",
    id: "rmslE3/5oJ",
    description: "Releases activity entry when a distribution was created",
  },
  activityRevoked: {
    defaultMessage: "{name} was revoked",
    id: "rawGR3qzR1",
    description: "Releases activity entry when a distribution was revoked",
  },
  activityMoved: {
    defaultMessage: "{name} moved to another destination",
    id: "jBI6kw4nRd",
    description: "Releases activity entry when a distribution moved to another destination",
  },
  activityRotated: {
    defaultMessage: "The hash of {name} was rotated",
    id: "ljoXkGCA2x",
    description: "Releases activity entry when a distribution's public hash was rotated",
  },
  activityLoadFailed: {
    defaultMessage: "Couldn't load the release activity.",
    id: "RUMUgMLrMP",
    description: "Error when the Releases activity feed fails to load",
  },
  personFilter: {
    defaultMessage: "Person",
    id: "q0tDrHavvM",
    description: "Name of the activity filter for the member who made a change",
  },
  distributionFilter: {
    defaultMessage: "Distribution",
    id: "hA3mo2J/ft",
    description: "Name of the activity filter for one distribution",
  },
  unknownDistribution: {
    defaultMessage: "Unknown distribution",
    id: "ECPvEqhhYN",
    description: "Shown in the filter when the chosen distribution no longer exists",
  },
  categoryLabel: {
    defaultMessage: "Kind of activity",
    id: "3OblIyBnNX",
    description: "Accessible label for the activity category filter",
  },
  categoryAll: {
    defaultMessage: "All activity",
    id: "QHgMhcQnCD",
    description: "Activity filter that shows everything",
  },
  categoryPublishing: {
    defaultMessage: "Publishing",
    id: "mZcR+xFVvX",
    description: "Activity filter that shows releases",
  },
  categoryDistributions: {
    defaultMessage: "Distributions",
    id: "hdYMcqdnVD",
    description: "Activity filter that shows changes to distributions such as moves and settings",
  },
  categoryExperiments: {
    defaultMessage: "Experiments",
    id: "0bu2FhbbCd",
    description: "Activity filter that shows changes to experiments",
  },
  today: {
    defaultMessage: "Today · {date}",
    id: "PIslO3maNA",
    description: "Day heading in the activity feed for the current day",
  },
  yesterday: {
    defaultMessage: "Yesterday · {date}",
    id: "DEy5z0dXes",
    description: "Day heading in the activity feed for the previous day",
  },
  timeZone: {
    defaultMessage: "Times in {timeZone}",
    id: "cBd/lAKhTi",
    description:
      "Which time zone the activity feed uses; timeZone is a name such as Australia/Sydney",
  },
  loadOlder: {
    defaultMessage: "Load older activity",
    id: "dc/5gF3Z26",
    description: "Button that loads the next page of the activity feed",
  },
  loadOlderFailed: {
    defaultMessage: "Couldn't load older activity.",
    id: "TulgqaiBFZ",
    description: "Error when the next page of the activity feed fails to load",
  },
  endOfActivity: {
    defaultMessage: "That is all the activity.",
    id: "NWdMbygrn4",
    description: "Shown at the end of the activity feed",
  },
  activityReleased: {
    defaultMessage: "Release {sequence, number} of {name} was published",
    id: "x0Ylc7UNEr",
    description: "Activity entry for a published release of the distribution called name",
  },
  activityReleaseFailed: {
    defaultMessage: "Release {sequence, number} of {name} failed",
    id: "+tfLmg8N3o",
    description: "Activity entry for a failed release of the distribution called name",
  },
  activityUpdated: {
    defaultMessage: "The settings of {name} were changed",
    id: "oVfE76afJT",
    description: "Activity entry when the settings of the distribution called name were edited",
  },
  translationCount: {
    defaultMessage: "{count, plural, one {# translation changed} other {# translations changed}}",
    id: "9i1N8lBfcA",
    description: "How many translations a release changed, in the activity feed",
  },
  activityMovedFromTo: {
    defaultMessage: "From {from} to {to}",
    id: "eJYq6JCNyg",
    description: "Detail of a move in the activity feed; from and to are destination names",
  },
  activityChangedFields: {
    defaultMessage: "Changed: {fields}",
    id: "ICtJ5HFcZv",
    description: "Detail of a settings change in the activity feed; fields is a list",
  },
  fieldName: {
    defaultMessage: "name",
    id: "hIFU7JIzqu",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldFormat: {
    defaultMessage: "format",
    id: "1VWTkt6Pn1",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldFiles: {
    defaultMessage: "files",
    id: "mfSoo13hcy",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldLocales: {
    defaultMessage: "languages",
    id: "Uf6p1Nvwij",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldDestination: {
    defaultMessage: "destination",
    id: "OnZOfzC5C6",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldAvailability: {
    defaultMessage: "language availability",
    id: "sGBCVAhfv1",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldDisplayNames: {
    defaultMessage: "display names",
    id: "Y3mXibDPtk",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldLanguageMapping: {
    defaultMessage: "language mapping",
    id: "8Ey21zBd/8",
    description: "Distribution setting inside a list of changed settings",
  },
  experimentCreated: {
    defaultMessage: "Experiment {name} was created",
    id: "X16LInO/DY",
    description: "Activity entry when a Hyperlab experiment was created",
  },
  experimentUpdated: {
    defaultMessage: "Experiment {name} was updated",
    id: "Q12v60opX7",
    description: "Activity entry when a Hyperlab experiment was edited",
  },
  experimentActivated: {
    defaultMessage: "Experiment {name} was activated",
    id: "fe8InACjVY",
    description: "Activity entry when a Hyperlab experiment became active",
  },
  experimentArchived: {
    defaultMessage: "Experiment {name} was archived",
    id: "y0JmPZHMbi",
    description: "Activity entry when a Hyperlab experiment was archived",
  },
  experimentDrafted: {
    defaultMessage: "Experiment {name} went back to draft",
    id: "Dx+DJYMHj/",
    description: "Activity entry when a Hyperlab experiment was set back to draft",
  },
  partPacks: {
    defaultMessage: "Language packs",
    id: "qRw6Vcnv6A",
    description: "Part of an experiment that was edited, in the activity feed",
  },
  partVariants: {
    defaultMessage: "Variants",
    id: "KLDXpsYP5G",
    description: "Part of an experiment that was edited, in the activity feed",
  },
  partTraffic: {
    defaultMessage: "Traffic",
    id: "a9Y8jAnClX",
    description: "Part of an experiment that was edited, in the activity feed",
  },
  partFlags: {
    defaultMessage: "Flags",
    id: "QbRop+k2Nb",
    description: "Part of an experiment that was edited, in the activity feed",
  },
});
