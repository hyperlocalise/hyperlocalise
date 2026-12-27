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

export const fillingInFieldsMessages = defineMessages({
  yes: {
    defaultMessage: "Yes",
    id: "MNY6l1vWxj",
    description: "The value of a ticked custom field",
  },
  no: {
    defaultMessage: "No",
    id: "4PfVtd5IWM",
    description: "The value of a custom field that is not ticked",
  },
  notANumber: {
    defaultMessage: "Enter a number, such as {example}.",
    id: "ILBZyLzi5t",
    description: "Error when the value of a custom field for numbers is not a number",
  },
  notALink: {
    defaultMessage: "Enter a web address, such as example.com/brief.",
    id: "SjXxM4moxC",
    description: "Error when the value of a custom field for links is not a web address",
  },
  tooLong: {
    defaultMessage: "This is too long.",
    id: "FIVwJgBqZH",
    description: "Error when the value of a custom field is too long",
  },
  chooseOne: {
    defaultMessage: "Choose one.",
    id: "bT4uxzhiIU",
    description: "Error when a required custom field has no choice",
  },
  fillIn: {
    defaultMessage: "Fill this in.",
    id: "22zpH8ZVV2",
    description: "Error when a required custom field is empty",
  },
  required: {
    defaultMessage: "(required)",
    id: "2SzF37hPy3",
    description: "Said after the name of a required custom field, for screen readers",
  },
  choose: {
    defaultMessage: "Choose…",
    id: "2xO+wyLqjr",
    description: "Shown for a custom field without a choice, in a form",
  },
  chooseDate: {
    defaultMessage: "Choose a date…",
    id: "UudWcoN0DL",
    description: "Shown for a custom field without a date, in a form",
  },
  search: {
    defaultMessage: "Search choices…",
    id: "NoVzyEJvup",
    description: "Placeholder of the search in the choices of a custom field",
  },
  searchOrAdd: {
    defaultMessage: "Search or add a choice…",
    id: "JYZ4xVkp8X",
    description:
      "Placeholder of the search in the choices of a custom field, for people who can add one",
  },
  noChoices: {
    defaultMessage: "No choices yet",
    id: "+pV+5GdqId",
    description: "Shown when a custom field has no choices",
  },
  addChoice: {
    defaultMessage: "Add “{choice}”",
    id: "KnO0KMZQhn",
    description: "Adds what was typed as a new choice of a custom field",
  },
  editNamed: {
    defaultMessage: "{name}:",
    id: "62oZZqGP3o",
    description: "Name of a custom field before its value, for screen readers",
  },
  openNamed: {
    defaultMessage: "Open {name}",
    id: "pYoe1WlLRE",
    description: "Button that opens the link in a custom field",
  },
  jobDetails: {
    defaultMessage: "Job details",
    id: "WRUKVA+Cwx",
    description: "Heading of the custom fields of a job",
  },
  projectDetails: {
    defaultMessage: "Project details",
    id: "J75Znncu3y",
    description: "Heading of the custom fields of a project",
  },
  oneMissing: {
    defaultMessage: "{name} is missing",
    id: "rxOgKKXoCl",
    description: "Says which required custom field of a job or project is empty",
  },
  severalMissing: {
    defaultMessage:
      "{count, plural, one {# required field is empty} other {# required fields are empty}}",
    id: "I3hkGC4Gsj",
    description: "Says how many required custom fields of a job or project are empty",
  },
  setUpFields: {
    defaultMessage: "Set up fields",
    id: "tjKkARKpQk",
    description: "Link to the settings page for custom fields",
  },
  edit: {
    defaultMessage: "Edit",
    id: "ywOHD9RT1C",
    description: "Button that opens the form to fill in custom fields",
  },
  editJob: {
    defaultMessage: "Edit job details",
    id: "+RBC0ql/jU",
    description: "Title of the form to fill in the custom fields of a job",
  },
  editProject: {
    defaultMessage: "Edit project details",
    id: "D35oV3UwhA",
    description: "Title of the form to fill in the custom fields of a project",
  },
  editDescription: {
    defaultMessage: "Fill in the fields and save them together.",
    id: "gASNFXHPFq",
    description: "Description of the form to fill in custom fields, for screen readers",
  },
  save: {
    defaultMessage: "Save",
    id: "SYqhSD3Gem",
    description: "Button that saves custom fields",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the details",
    id: "spMu85hYHQ",
    description: "Title when saving custom fields fails",
  },
});
