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

export const webhooksPageContentMessages = defineMessages({
  createDialogDescription: {
    defaultMessage: "Sends events to an address of your own.",
    id: "SQrzIxcRnz",
    description: "Read out to screen readers when the dialog that adds a webhook endpoint opens",
  },
  urlPlaceholder: {
    defaultMessage: "https://example.com/webhooks",
    id: "Ku2txvhmy3",
    description: "Placeholder of the address of a new webhook endpoint. Keep the address as it is",
  },
  urlHint: {
    defaultMessage: "A public HTTPS address",
    id: "ABZfJEITS2",
    description:
      "Beside the buttons of the dialog that adds a webhook endpoint: which addresses work",
  },
  urlMissing: {
    defaultMessage: "Enter the address of the endpoint.",
    id: "Bh2xN7sgZY",
    description: "Error under the address of a new webhook endpoint",
  },
  eventsMissing: {
    defaultMessage: "Choose at least one job or content change.",
    id: "EuMT9aUDSt",
    description: "Error under the events of a new webhook endpoint when none is chosen",
  },
  descriptionPlaceholder: {
    defaultMessage: "What it is for",
    id: "yYFbQvLCoS",
    description: "Placeholder of the description of a new webhook endpoint",
  },
  noJobEvents: {
    defaultMessage: "No job changes",
    id: "zol+CgXKGC",
    description: "Value of the job changes that a webhook endpoint gets, when none is chosen",
  },
  noContentEvents: {
    defaultMessage: "No content changes",
    id: "UajWazdrgG",
    description: "Value of the content changes that a webhook endpoint gets, when none is chosen",
  },
  allContentEvents: {
    defaultMessage: "All content changes",
    id: "ocNT6Q6Z2U",
    description: "Value of the content changes that a webhook endpoint gets, when all are chosen",
  },
  searchEvents: {
    defaultMessage: "Search changes…",
    id: "YXql2qoEgA",
    description: "Placeholder of the search in the list of events that a webhook endpoint can get",
  },
  searchProjects: {
    defaultMessage: "Search projects…",
    id: "pzBe0Y7OsZ",
    description: "Placeholder of the search in the list of projects for a new webhook endpoint",
  },
  createFailed: {
    defaultMessage: "Couldn't add the endpoint",
    id: "HndUBAM1yu",
    description: "Title of the failure when a webhook endpoint could not be added",
  },
  secretDialogDescription: {
    defaultMessage: "Use it to check the webhook-signature header on each request.",
    id: "GEv/GY4FUU",
    description:
      "What the signing secret of a webhook endpoint is for. Keep webhook-signature as it is",
  },
  copySecret: {
    defaultMessage: "Copy secret",
    id: "JuUmCTYvsg",
    description: "Button that copies the signing secret of a webhook endpoint",
  },
  secretLost: {
    defaultMessage:
      "You can't see it again. If you lose it, rotate the signing secret of this endpoint.",
    id: "NB3cuKpl8+",
    description: "Text of the question when people close the signing secret without copying it",
  },
  pageTitle: {
    defaultMessage: "Webhooks",
    id: "SDPV5gwpkL",
    description: "Title of the webhooks settings page",
  },
  pageDescription: {
    defaultMessage:
      "Send signed events for job, file, string, translation, comment, and query changes to your own systems. Failed deliveries are retried for about a day.",
    id: "ChO8DX28FM",
    description: "Description at the top of the webhooks settings page",
  },
  addButton: {
    defaultMessage: "Add endpoint",
    id: "k0QQ1PVuts",
    description: "Button that opens the dialog to add a webhook endpoint",
  },
  sectionAriaLabel: {
    defaultMessage: "Webhook endpoints",
    id: "mf1cyANUCM",
    description: "Accessible label for the list of webhook endpoints",
  },
  loading: {
    defaultMessage: "Loading endpoints…",
    id: "tkW5GO4WZC",
    description: "Shown while webhook endpoints load",
  },
  loadFailed: {
    defaultMessage: "Couldn't load webhook endpoints.",
    id: "RzjX+gwiSr",
    description: "Error shown when webhook endpoints fail to load",
  },
  emptyTitle: {
    defaultMessage: "Send localization events to your own tools",
    id: "uNuR85Nb+l",
    description: "Headline in the first-run webhook setup screen",
  },
  emptyDescription: {
    defaultMessage:
      "Connect a public HTTPS URL and choose which workspace changes it should receive.",
    id: "H5R4GF5H7u",
    description:
      "Short introduction shown above the webhook setup steps when the workspace has no endpoints",
  },
  emptySecurityNote: {
    defaultMessage: "Every event is signed. Failed deliveries retry automatically for about a day.",
    id: "206umntSDm",
    description: "Security and reliability reassurance on the webhook first-run screen",
  },
  emptyAddEndpoint: {
    defaultMessage: "Set up your first endpoint",
    id: "qRoEdk1nMe",
    description: "Primary call to action on the webhook first-run screen",
  },
  emptyStepOne: {
    defaultMessage: "Connect your endpoint",
    id: "uiCoZFE1/n",
    description: "First onboarding step heading",
  },
  emptyStepOneDescription: {
    defaultMessage: "Use a public HTTPS URL that can receive POST requests.",
    id: "UVUtSaRR7O",
    description: "First onboarding step instructions",
  },
  emptyStepTwo: {
    defaultMessage: "Choose what matters",
    id: "wcgCU03iO2",
    description: "Second onboarding step heading",
  },
  emptyStepTwoDescription: {
    defaultMessage: "Filter by project and choose job or content events.",
    id: "hKTAd4ST/I",
    description: "Second onboarding step instructions",
  },
  emptyStepThree: {
    defaultMessage: "Verify the first delivery",
    id: "7plK1UASUB",
    description: "Third onboarding step heading",
  },
  emptyStepThreeDescription: {
    defaultMessage: "Copy the signing secret, then send a test event.",
    id: "9ns1kt4P5h",
    description: "Third onboarding step instructions",
  },
  turnOffTitle: {
    defaultMessage: "Turn off this endpoint?",
    id: "RN8e/iPjOL",
    description: "Title of the question before a webhook endpoint is turned off",
  },
  turnOffDescription: {
    defaultMessage:
      "It stops getting events, and those still waiting to be sent are dropped. You can turn it on again later.",
    id: "RYjKFpvS6I",
    description: "What turning off a webhook endpoint does, in the question before it",
  },
  rotateTitle: {
    defaultMessage: "Rotate the signing secret?",
    id: "RVOn2fZK+v",
    description: "Title of the question before a webhook endpoint gets a new signing secret",
  },
  rotateDescription: {
    defaultMessage:
      "You see the new secret once. The old one keeps working for a day, so you can switch without missing events.",
    id: "PzzudGBDfF",
    description:
      "What a new signing secret for a webhook endpoint means, in the question before it",
  },
  columnEndpoint: {
    defaultMessage: "Endpoint",
    id: "NN3IIq7h8i",
    description: "Heading of the column with the addresses of webhook endpoints",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "sP/9I/1HvH",
    description: "Heading of the column that says whether a webhook endpoint is on",
  },
  columnEvents: {
    defaultMessage: "Changes",
    id: "eCle2LLXDF",
    description:
      "Heading of the column with the changes that a webhook endpoint hears about, such as a new job",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "BL0Sf/Hs7q",
    description:
      "Heading, for screen readers, of the column with the menu of each webhook endpoint",
  },
  actionsFor: {
    defaultMessage: "Actions for {url}",
    id: "6nSlFUBaCi",
    description: "Name of the menu of one webhook endpoint",
  },
  deliveriesOf: {
    defaultMessage: "Recent deliveries to {url}",
    id: "4bs2hcIQw6",
    description: "Button before the address of a webhook endpoint that opens what was sent to it",
  },
  loadingDeliveries: {
    defaultMessage: "Loading deliveries…",
    id: "J/cdeS7APT",
    description:
      "Read out by screen readers while the recent deliveries of a webhook endpoint load",
  },
  pendingRedeliveryUnavailable: {
    defaultMessage: "Send again is available after this delivery finishes.",
    id: "BxrQV4SiLD",
    description: "Explanation for why a pending webhook delivery cannot be redelivered yet",
  },
  testRedeliveryUnavailable: {
    defaultMessage: "Test events cannot be sent again.",
    id: "4C+ryPjrjx",
    description: "Explanation for why a test webhook event cannot be redelivered",
  },
  disabledRedeliveryUnavailable: {
    defaultMessage: "Turn on this endpoint before sending the event again.",
    id: "UJsbW3oKk4",
    description: "Explanation for why a delivery cannot be redelivered to a disabled endpoint",
  },
  allEvents: {
    defaultMessage: "All job changes",
    id: "V1PgwPg/Qj",
    description: "Shown for an endpoint that receives every event type",
  },
  statusEnabled: {
    defaultMessage: "On",
    id: "5xlum4oDd8",
    description: "Badge for an enabled webhook endpoint",
  },
  statusDisabled: {
    defaultMessage: "Off",
    id: "Ad0wUKTGmg",
    description: "Badge for a disabled webhook endpoint",
  },
  statusAutoDisabled: {
    defaultMessage: "Too many failures",
    id: 'EnvbYQy2Eu',
    description: "Badge for a webhook endpoint switched off after failing many times in a row",
  },
  sendTest: {
    defaultMessage: "Send test",
    id: "ML0JU1IYs2",
    description: "Button that sends a test event to a webhook endpoint",
  },
  enableEndpoint: {
    defaultMessage: "Turn on endpoint",
    id: "LhH3NlAW/M",
    description: "Button that enables a disabled webhook endpoint",
  },
  disableEndpoint: {
    defaultMessage: "Turn off endpoint",
    id: "efpZRKW9EL",
    description: "Button that disables an enabled webhook endpoint",
  },
  rotateSecret: {
    defaultMessage: "Rotate signing secret",
    id: "wJWhfdRQLL",
    description: "Button that replaces a webhook endpoint's signing secret",
  },
  deleteEndpoint: {
    defaultMessage: "Delete endpoint",
    id: "GXE/RN7dvc",
    description: "Button that opens the confirmation to delete a webhook endpoint",
  },
  showDeliveries: {
    defaultMessage: "Recent deliveries",
    id: "AbJU2V5Jr4",
    description: "Button that shows the recent deliveries of a webhook endpoint",
  },
  hideDeliveries: {
    defaultMessage: "Hide deliveries",
    id: "k4mOocaHXm",
    description: "Button that hides the recent deliveries of a webhook endpoint",
  },
  noDeliveries: {
    defaultMessage: "Nothing sent yet.",
    id: "MIDI/Oh5zT",
    description: "Shown when a webhook endpoint has no deliveries",
  },
  deliveryAttempts: {
    defaultMessage: "{count, plural, one {# attempt} other {# attempts}}",
    id: "q6THw9gW0+",
    description: "Number of attempts made for one webhook delivery",
  },
  deliverySucceeded: {
    defaultMessage: "Delivered",
    id: "kP+iWP1ZIP",
    description: "Status of a webhook delivery that succeeded",
  },
  deliveryPending: {
    defaultMessage: "Retrying",
    id: "IwYDKgaQgi",
    description: "Status of a webhook delivery waiting for another attempt",
  },
  deliveryFailed: {
    defaultMessage: "Failed",
    id: "DaQjpTr9aL",
    description: "Status of a webhook delivery that failed for good",
  },
  testSucceeded: {
    defaultMessage: "Delivered",
    id: "YGM7a3zf26",
    description:
      "Replaces the words on the Send test button for two seconds after the test event was delivered",
  },
  testFailed: {
    defaultMessage: "Couldn't deliver the test event",
    id: "cLv5xC2dPt",
    description: "Title of the message shown when a test webhook event was not delivered",
  },
  testFailedReason: {
    defaultMessage: "Reason: {reason}",
    id: "EKeN0DMUm6",
    description:
      "Why a test webhook event was not delivered. The reason is a short error code or an HTTP status",
  },
  actionFailed: {
    defaultMessage: "Something went wrong. Try again.",
    id: "PmG/4bTauY",
    description: "Generic toast when a webhook endpoint action fails",
  },
  createDialogTitle: {
    defaultMessage: "Add webhook endpoint",
    id: "EK98wA5/s7",
    description: "Title of the dialog that adds a webhook endpoint",
  },
  urlLabel: {
    defaultMessage: "Endpoint URL",
    id: "1nE10owktS",
    description: "Label for the webhook endpoint URL field",
  },
  descriptionLabel: {
    defaultMessage: "Description",
    id: "CluVavzlk9",
    description: "Label for the optional webhook endpoint description field",
  },
  projectLabel: {
    defaultMessage: "Project",
    id: "ZXvgvgc4pb",
    description: "Label for the optional webhook endpoint project filter",
  },
  allProjects: {
    defaultMessage: "All projects",
    id: "XMp9QG0H/t",
    description: "Select option that delivers webhook events for every project",
  },
  eventsLabel: {
    defaultMessage: "Job changes",
    id: "17X5du4fQ1",
    description: "Label above the event type checkboxes when adding a webhook endpoint",
  },
  eventCreated: {
    defaultMessage: "Job created",
    id: "ngKtCPyOee",
    description: "Event type checkbox for job.created webhooks",
  },
  eventStatusChanged: {
    defaultMessage: "Status changed",
    id: "UszH0kWuRQ",
    description: "Event type checkbox for job.status_changed webhooks",
  },
  eventAssigneeChanged: {
    defaultMessage: "Assignee changed",
    id: "AWDYKHksqH",
    description: "Event type checkbox for job.assignee_changed webhooks",
  },
  eventDueDateChanged: {
    defaultMessage: "Due date changed",
    id: "UNt/7D/9ge",
    description: "Event type checkbox for job.due_date_changed webhooks",
  },
  eventUrgencyChanged: {
    defaultMessage: "Marked as urgent or not",
    id: "bunkwXoJuN",
    description: "Event type checkbox for job.urgency_changed webhooks",
  },
  eventDetailsChanged: {
    defaultMessage: "Title or description changed",
    id: "awblgkR0ah",
    description: "Event type checkbox for job.details_changed webhooks",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "GKZSZqnivG",
    description: "Cancel button in webhook dialogs",
  },
  create: {
    defaultMessage: "Add endpoint",
    id: "yzMoCz6Bfe",
    description: "Submit button in the dialog that adds a webhook endpoint",
  },
  secretDialogTitle: {
    defaultMessage: "Signing secret",
    id: "LdX11hDGkn",
    description: "Title of the dialog that shows a webhook signing secret once",
  },
  deleteDialogTitle: {
    defaultMessage: "Delete this endpoint?",
    id: "c2gGM7FI2X",
    description: "Title of the dialog that confirms deleting a webhook endpoint",
  },
  deleteAddress: {
    defaultMessage: "This address stops getting events",
    id: "5EbxXijydZ",
    description: "Above the address of the webhook endpoint, in the question before deleting it",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete the endpoint",
    id: "Nv8UCcVxPu",
    description: "In the question before deleting a webhook endpoint, when it fails",
  },
  deleteDialogDescription: {
    defaultMessage: "It stops receiving events at once, and its delivery history goes with it.",
    id: "kCJQFWqneA",
    description: "Description of the dialog that confirms deleting a webhook endpoint",
  },
  contentEventsLabel: {
    defaultMessage: "Content changes",
    id: "fJRMRBJ2jM",
    description:
      "Label above the content event type checkboxes (files, strings, translations) when adding a webhook endpoint",
  },
  eventSourceFileUploaded: {
    defaultMessage: "Source file uploaded",
    id: "u9ST9l4FrQ",
    description: "Event type checkbox for source_file.uploaded webhooks",
  },
  eventStringAdded: {
    defaultMessage: "String added",
    id: "OJ2aEtjRHo",
    description: "Event type checkbox for string.added webhooks",
  },
  eventStringUpdated: {
    defaultMessage: "String updated",
    id: "ULGHY42Yi2",
    description: "Event type checkbox for string.updated webhooks",
  },
  eventStringDeleted: {
    defaultMessage: "String deleted",
    id: "VMWjUy+okM",
    description: "Event type checkbox for string.deleted webhooks",
  },
  eventTranslationUpdated: {
    defaultMessage: "Translation updated",
    id: "zbnzo8KE9g",
    description: "Event type checkbox for translation.updated webhooks",
  },
  eventTranslationApproved: {
    defaultMessage: "Translation approved",
    id: "kTYNgt4Lob",
    description: "Event type checkbox for translation.approved webhooks",
  },
  eventTranslationDeleted: {
    defaultMessage: "Translation deleted",
    id: "W/5/4S/FOU",
    description: "Event type checkbox for translation.deleted webhooks",
  },
  eventCommentAdded: {
    defaultMessage: "Comment added",
    id: "bdvZdnWLnK",
    description: "Event type checkbox for comment.added webhooks: a comment on a string or a query",
  },
  eventQueryAdded: {
    defaultMessage: "Query added",
    id: "wpkebVhI4Q",
    description: "Event type checkbox for query.added webhooks: a new question about the content",
  },
  eventFileTranslated: {
    defaultMessage: "File fully translated in a language",
    id: "qs4vg2pBkD",
    description: "Event type checkbox for file.translated webhooks",
  },
  eventFileApproved: {
    defaultMessage: "File fully approved in a language",
    id: "mRj46CjvjY",
    description: "Event type checkbox for file.approved webhooks",
  },
  eventProjectTranslated: {
    defaultMessage: "Project fully translated in a language",
    id: "dkBlKWSmcw",
    description: "Event type checkbox for project.translated webhooks",
  },
  eventProjectApproved: {
    defaultMessage: "Project fully approved in a language",
    id: "A2++EdOhqa",
    description: "Event type checkbox for project.approved webhooks",
  },
  previousSecretValidUntil: {
    defaultMessage:
      "Deliveries are also signed with the old secret until {date}, so you can switch without missing events.",
    id: "ctaPvkk8uq",
    description:
      "Note in the new secret dialog after a rotation: until when the previous webhook secret still signs deliveries",
  },
  previousSecretActive: {
    defaultMessage: "Old secret valid until {date}",
    id: "dbqhrJTDLX",
    description:
      "Small note on a webhook endpoint while the secret replaced by a rotation still signs deliveries",
  },
  redeliver: {
    defaultMessage: "Send again",
    id: "Je5xNUfPcq",
    description: "Button that queues a finished webhook delivery to be sent again",
  },
  redeliverQueued: {
    defaultMessage: "Queued",
    id: "l5dPVVIJni",
    description:
      "Shown for two seconds beside a webhook delivery after it was queued to be sent again",
  },
  updateFailed: {
    defaultMessage: "Couldn't update the webhook endpoint",
    id: "4Qaz91fIXl",
    description: "Title of the message shown when switching a webhook endpoint on or off fails",
  },
  rotateFailed: {
    defaultMessage: "Couldn't rotate the signing secret",
    id: "r2tLhmZ2X4",
    description: "Title of the message shown when a new webhook signing secret could not be made",
  },
  redeliverFailed: {
    defaultMessage: "Couldn't send the delivery again",
    id: "oq0IXtvVSO",
    description: "Title of the message shown when a webhook delivery could not be queued again",
  },
});
