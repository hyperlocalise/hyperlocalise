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

export const teamRoleSchema = z.enum(["manager", "member"]);

const teamNameAndSlugSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
});

export const createTeamBodySchema = teamNameAndSlugSchema.extend({
  /** An outside vendor's team (`api/auth/vendor-access.ts`). Chosen when the team is made only. */
  isVendor: z.boolean().optional(),
});

export const updateTeamBodySchema = teamNameAndSlugSchema
  .partial()
  .extend({ aiDisabled: z.boolean().optional() })
  .refine(
    (value) =>
      value.name !== undefined || value.slug !== undefined || value.aiDisabled !== undefined,
  );

export const addTeamMemberBodySchema = z
  .object({
    workosUserId: z.string().trim().min(1).max(256).optional(),
    email: z.string().trim().email().optional(),
    role: teamRoleSchema.optional(),
  })
  .refine((value) => value.workosUserId !== undefined || value.email !== undefined, {
    message: "workosUserId or email is required",
  });

export const teamIdParamsSchema = z.object({
  teamId: z.string().uuid(),
});

export const teamMemberParamsSchema = z.object({
  teamId: z.string().uuid(),
  workosUserId: z.string().min(1).max(256),
});

export const teamRecordSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string(),
  slug: z.string(),
  name: z.string(),
  isVendor: z.boolean(),
  /** AI is off for every project the team owns. Never set for a vendor team, which owns none. */
  aiDisabled: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const teamSummarySchema = teamRecordSchema
  .pick({
    id: true,
    slug: true,
    name: true,
    isVendor: true,
    aiDisabled: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    memberCount: z.number(),
    currentUserRole: teamRoleSchema.nullable(),
  });

export const teamMemberSchema = z.object({
  workosUserId: z.string().max(256),
  email: z.string().email(),
  role: teamRoleSchema,
});

export const teamResponseSchema = z.object({
  team: teamRecordSchema,
});

export const teamWithMembersResponseSchema = z.object({
  team: teamRecordSchema.extend({
    members: z.array(teamMemberSchema),
  }),
});

export const teamsResponseSchema = z.object({
  teams: z.array(teamSummarySchema),
});

export const teamMemberResponseSchema = z.object({
  member: teamMemberSchema,
});

export const organizationMemberDirectoryEntrySchema = z.object({
  workosUserId: z.string().max(256),
  email: z.string().email(),
});

export const organizationMemberDirectoryResponseSchema = z.object({
  members: z.array(organizationMemberDirectoryEntrySchema),
});

export type TeamRole = z.infer<typeof teamRoleSchema>;
export type CreateTeamBody = z.infer<typeof createTeamBodySchema>;
export type UpdateTeamBody = z.infer<typeof updateTeamBodySchema>;
export type AddTeamMemberBody = z.infer<typeof addTeamMemberBodySchema>;
export type TeamIdParams = z.infer<typeof teamIdParamsSchema>;
export type TeamMemberParams = z.infer<typeof teamMemberParamsSchema>;
export type TeamRecord = z.infer<typeof teamRecordSchema>;
export type TeamResponse = z.infer<typeof teamResponseSchema>;
export type TeamWithMembersResponse = z.infer<typeof teamWithMembersResponseSchema>;
export type TeamsResponse = z.infer<typeof teamsResponseSchema>;
export type TeamMemberResponse = z.infer<typeof teamMemberResponseSchema>;
