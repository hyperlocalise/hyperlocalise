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
  translationCount: {
    defaultMessage: "{count, plural, one {# translation changed} other {# translations changed}}",
    id: "9i1N8lBfcA",
    description: "How many translations a release changed, in the activity feed",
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
  releasePublished: {
    defaultMessage: "{actor} published release {sequence, number} of {name}",
    id: "hqsECj0eoF",
    description: "Release activity: a person published a release of the distribution called name",
  },
  releaseFailed: {
    defaultMessage: "{actor} tried to publish release {sequence, number} of {name}, but it failed",
    id: "r8cPB1Le5M",
    description: "Release activity: a release of the distribution called name failed",
  },
  distributionCreated: {
    defaultMessage: "{actor} created {name}",
    id: "yT/IwtRNGc",
    description: "Release activity: a person created the distribution called name",
  },
  distributionUpdated: {
    defaultMessage: "{actor} changed the settings of {name}",
    id: "k+TCZe4AIz",
    description: "Release activity: a person changed the distribution called name",
  },
  distributionMoved: {
    defaultMessage: "{actor} moved {name} to another destination",
    id: "bLWvtRTFaY",
    description:
      "Release activity: a person moved the distribution called name to another place that serves it",
  },
  distributionRotated: {
    defaultMessage: "{actor} rotated the hash of {name}",
    id: "tMo6631/iO",
    description: "Release activity: a person gave the distribution called name a new public hash",
  },
  distributionRevoked: {
    defaultMessage: "{actor} revoked {name}",
    id: "iRfeGT+LUK",
    description: "Release activity: a person revoked the distribution called name",
  },
  experimentAdded: {
    defaultMessage: "{actor} created the experiment {name}",
    id: "HN/uK9nxAD",
    description: "Release activity: a person created a Hyperlab experiment",
  },
  experimentChanged: {
    defaultMessage: "{actor} changed the experiment {name}",
    id: "w+Xjz1Yh8j",
    description: "Release activity: a person changed a Hyperlab experiment",
  },
  experimentTurnedOn: {
    defaultMessage: "{actor} turned on the experiment {name}",
    id: "yaOXcqkOfG",
    description: "Release activity: a Hyperlab experiment became active",
  },
  experimentPutAway: {
    defaultMessage: "{actor} archived the experiment {name}",
    id: "9P6alKZcuL",
    description: "Release activity: a person archived a Hyperlab experiment",
  },
  experimentBackToDraft: {
    defaultMessage: "{actor} set the experiment {name} back to draft",
    id: "YvkPPFMgCB",
    description: "Release activity: a Hyperlab experiment became a draft again",
  },
  viewRelease: {
    defaultMessage: "View release",
    id: "fxilD/2SXQ",
    description: "Button in the release activity that opens the release",
  },
  viewDistribution: {
    defaultMessage: "View distribution",
    id: "Nqt4lk9lkf",
    description: "Button in the release activity that opens the distribution",
  },
  viewExperiment: {
    defaultMessage: "View experiment",
    id: "BtqyJtdz+P",
    description: "Button in the release activity that opens the Hyperlab experiment",
  },
});
