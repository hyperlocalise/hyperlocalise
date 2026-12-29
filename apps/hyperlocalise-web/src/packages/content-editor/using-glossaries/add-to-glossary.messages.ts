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

export const addToGlossaryMessages = defineMessages({
  addToGlossaryTitle: {
    defaultMessage: "Add concept",
    id: "yHzpNMhujK",
    description: "Heading for adding a CAT segment as a team glossary concept",
  },
  addToGlossaryNote: {
    defaultMessage: "Shared with {teamName}.",
    id: "0P74I0pkYn",
    description: "Helper note that CAT glossary concepts are shared with the project team",
  },
  addToGlossarySharedWithTeam: {
    defaultMessage: "Shared with {teamName}.",
    id: "lqlgwfZWDU",
    description: "Default team glossary name and helper copy when adding from CAT",
  },
  addToGlossaryNoteFallback: {
    defaultMessage: "Shared with other members.",
    id: "M4H/tfQ3tg",
    description: "Fallback CAT add-concept note when the project has no team name",
  },
  addToGlossaryPickerLabel: {
    defaultMessage: "Team glossary",
    id: "eAP4Lzg+22",
    description: "Label for choosing which attached team glossary receives the new concept",
  },
  addToGlossaryPrimaryLabel: {
    defaultMessage: "Primary term",
    id: "4NxMcshAkK",
    description: "Label for the concept primary term when adding from CAT",
  },
  addToGlossaryDefinitionLabel: {
    defaultMessage: "Definition",
    id: "5jQYM3pK9b",
    description: "Label for the concept definition when adding from CAT",
  },
  addToGlossaryTranslatableLabel: {
    defaultMessage: "Translatable",
    id: "H8w9IQ1LTK",
    description: "Label for whether the CAT glossary concept can have target-language terms",
  },
  addToGlossaryTargetLabel: {
    defaultMessage: "Target term",
    id: "wXVgCxM5O7",
    description: "Label for the target-language term on a CAT glossary concept",
  },
  addToGlossaryAction: {
    defaultMessage: "Add concept",
    id: "se+wYPhHUq",
    description: "Button that creates a draft glossary concept from CAT",
  },
  addToGlossaryFailed: {
    defaultMessage: "Couldn't add the concept to the glossary",
    id: "V6TMksdoGE",
    description: "Fallback error when CAT add-to-glossary fails",
  },
  addToGlossaryPickerPlaceholder: {
    defaultMessage: "Select team glossary",
    id: "gjz2sY/l+i",
    description: "Placeholder on the CAT team glossary picker when none is selected",
  },
  addToGlossaryPickerSearchPlaceholder: {
    defaultMessage: "Search team glossaries...",
    id: "dZjmTiak7a",
    description: "Search placeholder in the CAT team glossary picker",
  },
  addToGlossaryPickerEmpty: {
    defaultMessage: "No team glossaries found.",
    id: "bEDQLfblvP",
    description: "Empty search result in the CAT team glossary picker",
  },
  addToGlossaryCreateDialogTitle: {
    defaultMessage: "Create team glossary",
    id: "TmRQa9i4X5",
    description: "Title of the CAT dialog that creates a team glossary",
  },
  addToGlossaryCreateOption: {
    defaultMessage: "Create new",
    id: "fJMsDnWedi",
    description: "Picker option to create a team glossary from CAT",
  },
  addToGlossaryCreateNameLabel: {
    defaultMessage: "Glossary name",
    id: "+iTCqdA5ec",
    description: "Accessible label for the new team glossary name in CAT",
  },
  addToGlossaryCreateAction: {
    defaultMessage: "Create",
    id: "2hGlbn4iZa",
    description: "Button that creates a team glossary from CAT",
  },
  addToGlossaryCreateFailed: {
    defaultMessage: "Couldn't create the team glossary",
    id: "kKeFiZ0v0W",
    description: "Fallback error when CAT cannot create a team glossary",
  },
  addToGlossaryPickerRequired: {
    defaultMessage: "Choose a glossary.",
    id: "zSQH6OqDCF",
    description: "Error when a term is added in the editor without a glossary",
  },
  addToGlossaryNameRequired: {
    defaultMessage: "Enter a name for the glossary.",
    id: "ed1Jvlweux",
    description: "Error when a glossary is created in the editor without a name",
  },
  addToGlossaryPrimaryRequired: {
    defaultMessage: "Enter the term.",
    id: "HYQpUOhynh",
    description: "Error when a term is added to a glossary in the editor without its source text",
  },
});
