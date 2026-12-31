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
import * as React from "react";
import * as SDK from "@ui-sdk/react/avatar";

import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";
import { identityTintClass } from "@/lib/primitives/identity-visuals";

import { type SemanticIntent, semanticIntentClasses } from "./semantic-intent";

/** None of the parts take `className` or `style`. When no prop fits, add one here. */
type SlotProps<T extends React.ElementType> = WithoutStyling<
  Omit<React.ComponentProps<T>, "children">
> & {
  children?: React.ReactNode;
};

const avatarSizeClassNames = {
  "2xs": "size-4 after:hidden",
  xs: "size-5",
  sm: "size-6",
  md: "size-7",
  default: "size-8",
  lg: "size-10",
} as const;

export type AvatarSize = keyof typeof avatarSizeClassNames;

/**
 * A person, a team or a project, as a picture or initials. Put the name beside it, or give the image
 * an `alt`. For an icon in a colored square, use `IconTile`.
 */
function Avatar({
  size = "default",
  shape = "circle",
  ...props
}: SlotProps<typeof SDK.Avatar> & {
  /**
   * `2xs` is 16px, `xs` 20px, `sm` 24px, `md` 28px, `default` 32px and `lg` 40px. The initials
   * follow it.
   */
  size?: AvatarSize;
  /** People are a `circle`. Use `square` for a project or another thing with a logo. */
  shape?: "circle" | "square";
}) {
  return (
    <SDK.Avatar
      {...withoutLayoutOverrides(props)}
      data-slot="avatar"
      data-size={size}
      className={cn(
        "group/avatar relative flex shrink-0 select-none after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-border after:mix-blend-darken dark:after:mix-blend-lighten",
        avatarSizeClassNames[size],
        shape === "circle" ? "rounded-full" : "rounded-lg data-[size=xs]:rounded-md",
      )}
    />
  );
}

function AvatarImage({
  fit = "cover",
  ...props
}: SlotProps<typeof SDK.AvatarImage> & {
  /** `contain` shows the whole of a logo that isn't square. */
  fit?: "cover" | "contain";
}) {
  return (
    <SDK.AvatarImage
      {...withoutLayoutOverrides(props)}
      data-slot="avatar-image"
      className={cn(
        "aspect-square size-full rounded-[inherit]",
        fit === "cover" ? "object-cover" : "object-contain",
      )}
    />
  );
}

const avatarFallbackToneClassNames = {
  muted: "bg-muted-opaque text-muted-foreground",
  /** For a picture that brings its own background. */
  transparent: "bg-transparent",
  category1: "bg-category-1-muted text-category-1",
  category2: "bg-category-2-muted text-category-2",
  category3: "bg-category-3-muted text-category-3",
  category4: "bg-category-4-muted text-category-4",
  category5: "bg-category-5-muted text-category-5",
  category6: "bg-category-6-muted text-category-6",
  category7: "bg-category-7-muted text-category-7",
  category8: "bg-category-8-muted text-category-8",
} as const;

export type AvatarFallbackTone = keyof typeof avatarFallbackToneClassNames;

function AvatarFallback({
  identity,
  tone = "muted",
  ...props
}: SlotProps<typeof SDK.AvatarFallback> & {
  /** The person's ID. They get the same color wherever they appear. Wins over `tone`. */
  identity?: string;
  tone?: AvatarFallbackTone;
}) {
  return (
    <SDK.AvatarFallback
      {...withoutLayoutOverrides(props)}
      data-slot="avatar-fallback"
      className={cn(
        "flex size-full items-center justify-center rounded-[inherit] text-2xs leading-none font-medium group-data-[size=default]/avatar:text-xs group-data-[size=lg]/avatar:text-sm",
        identity ? identityTintClass(identity) : avatarFallbackToneClassNames[tone],
      )}
    />
  );
}

/**
 * A small dot or icon in the corner. With an `intent` it is large enough to tell icons apart, for
 * what the person did: a reply, a string sent back.
 */
function AvatarBadge({
  intent,
  ...props
}: WithoutStyling<React.ComponentProps<"span">> & { intent?: SemanticIntent }) {
  return (
    // oxlint-disable-next-line hyperlocalise/icon-size -- a mark inside a circle
    <span
      {...withoutLayoutOverrides(props)}
      data-slot="avatar-badge"
      className={cn(
        "absolute z-10 inline-flex items-center justify-center rounded-full ring-2 ring-background select-none",
        intent
          ? cn("-end-1 -bottom-1 size-4 [&>svg]:size-2.5", semanticIntentClasses(intent, "solid"))
          : cn(
              "end-0 bottom-0 size-2 bg-primary-solid text-primary-foreground bg-blend-color [&>svg]:hidden",
              "group-data-[size=default]/avatar:size-2.5 group-data-[size=default]/avatar:[&>svg]:block group-data-[size=default]/avatar:[&>svg]:size-2",
              "group-data-[size=lg]/avatar:size-3 group-data-[size=lg]/avatar:[&>svg]:block group-data-[size=lg]/avatar:[&>svg]:size-2",
            ),
      )}
    />
  );
}

/** Overlaps the avatars inside it. Give them all the same `size`. */
function AvatarGroup(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="avatar-group"
      className="group/avatar-group flex shrink-0 -space-x-2 has-data-[size=sm]:-space-x-1.5 has-data-[size=xs]:-space-x-1.5 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-background"
    />
  );
}

/** How many more there are. It takes the size of the avatars in its group. */
function AvatarGroupCount(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    // oxlint-disable-next-line hyperlocalise/icon-size -- fits the avatars beside it
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="avatar-group-count"
      className={cn(
        "relative flex size-8 shrink-0 items-center justify-center rounded-full bg-muted-opaque text-xs leading-none font-medium text-muted-foreground ring-2 ring-background [&>svg]:size-4",
        "group-has-data-[size=xs]/avatar-group:size-5 group-has-data-[size=xs]/avatar-group:text-2xs group-has-data-[size=xs]/avatar-group:[&>svg]:size-3",
        "group-has-data-[size=sm]/avatar-group:size-6 group-has-data-[size=sm]/avatar-group:text-2xs group-has-data-[size=sm]/avatar-group:[&>svg]:size-3",
        "group-has-data-[size=lg]/avatar-group:size-10 group-has-data-[size=lg]/avatar-group:text-sm group-has-data-[size=lg]/avatar-group:[&>svg]:size-5",
      )}
    />
  );
}

export { Avatar, AvatarImage, AvatarFallback, AvatarGroup, AvatarGroupCount, AvatarBadge };
