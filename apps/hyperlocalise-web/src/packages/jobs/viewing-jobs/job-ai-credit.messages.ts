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

export const jobAiCreditMessages = defineMessages({
  label: {
    defaultMessage: "AI credit",
    id: "3gQeZa1ff7",
    description: "Names the row of a job's details that says how much AI credit it used",
  },
  used: {
    defaultMessage: "{amount} used",
    id: "7yMqwn2f2P",
    description: "How much AI credit a job used. {amount} is money, such as $1.79",
  },
  usedSoFar: {
    defaultMessage: "{amount} used so far",
    id: "Fako4BIJgp",
    description: "How much AI credit a job used while it runs. {amount} is money, such as $1.79",
  },
  usedAndEstimated: {
    defaultMessage: "{amount} used, estimated {estimate}",
    id: "zdDSfcnF0X",
    description:
      "How much AI credit a job used, beside what was estimated before it ran. Both are money, such as $1.79 and ~$1.86",
  },
  under: {
    defaultMessage: "under {amount}",
    id: "jt3ZhzyRs4",
    description: "Used or estimated AI credit that is less than a cent: under $0.01",
  },
});
