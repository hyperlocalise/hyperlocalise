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
import { z } from "zod";

import { successEnvelopeSchema } from "@/api/response.schema";

export const checkFigmaAccessTokenBodySchema = z.object({
  accessToken: z.string().trim().min(1).max(512),
});

export const checkFigmaAccessTokenResponseSchema = successEnvelopeSchema(
  "figmaAccessToken",
  z.object({
    connectionId: z.uuid(),
    userId: z.uuid(),
  }),
);
