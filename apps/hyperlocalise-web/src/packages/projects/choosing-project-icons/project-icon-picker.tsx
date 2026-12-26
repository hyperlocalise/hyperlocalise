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
import { CheckIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useIntl, type MessageDescriptor } from "react-intl";

import { Text, Title } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";
import { RadioGroup, RadioGroupOption } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";
import {
  PROJECT_ICON_CATEGORIES,
  PROJECT_ICON_COLORS,
  PROJECT_ICON_EMOJIS,
  PROJECT_ICON_GLYPHS,
  matchesProjectIconQuery,
  type ProjectIcon,
  type ProjectIconCategory,
  type ProjectIconColor,
} from "./project-icon";

import { projectIconPickerMessages } from "./project-icon-picker.messages";
import {
  PROJECT_ICON_COMPONENTS,
  PROJECT_ICON_TILE_CLASS,
  ProjectIconTile,
  projectIconSwatchStyle,
  type ProjectIconTileSize,
} from "./project-icon-tile";

type PickerTab = ProjectIcon["type"];

const CATEGORY_MESSAGES: Record<ProjectIconCategory, MessageDescriptor> = {
  work: projectIconPickerMessages.categoryWork,
  smileysPeople: projectIconPickerMessages.categorySmileysPeople,
  animalsNature: projectIconPickerMessages.categoryAnimalsNature,
  foodDrink: projectIconPickerMessages.categoryFoodDrink,
  activity: projectIconPickerMessages.categoryActivity,
  travelPlaces: projectIconPickerMessages.categoryTravelPlaces,
  objects: projectIconPickerMessages.categoryObjects,
  symbols: projectIconPickerMessages.categorySymbols,
};

const COLOR_MESSAGES: Record<ProjectIconColor, MessageDescriptor> = {
  rose: projectIconPickerMessages.colorRose,
  peach: projectIconPickerMessages.colorPeach,
  butter: projectIconPickerMessages.colorButter,
  mint: projectIconPickerMessages.colorMint,
  sage: projectIconPickerMessages.colorSage,
  sky: projectIconPickerMessages.colorSky,
  periwinkle: projectIconPickerMessages.colorPeriwinkle,
  lavender: projectIconPickerMessages.colorLavender,
  blush: projectIconPickerMessages.colorBlush,
  stone: projectIconPickerMessages.colorStone,
};

/** Icon name or emoji, as the picker labels and keys its cells. */
type PickerCell = { key: string; label: string; icon: ProjectIcon };

function groupCells(
  tab: PickerTab,
  color: ProjectIconColor,
  query: string,
): { category: ProjectIconCategory; cells: PickerCell[] }[] {
  const cells: (PickerCell & { category: ProjectIconCategory })[] =
    tab === "icon"
      ? PROJECT_ICON_GLYPHS.filter((glyph) =>
          matchesProjectIconQuery(`${glyph.name.replaceAll("-", " ")} ${glyph.keywords}`, query),
        ).map((glyph) => ({
          key: glyph.name,
          label: glyph.name.replaceAll("-", " "),
          category: glyph.category,
          icon: { type: "icon", name: glyph.name, color },
        }))
      : PROJECT_ICON_EMOJIS.filter((entry) => matchesProjectIconQuery(entry.keywords, query)).map(
          (entry) => ({
            key: entry.emoji,
            label: entry.keywords.split(" ")[0] ?? entry.emoji,
            category: entry.category,
            icon: { type: "emoji", emoji: entry.emoji, color },
          }),
        );

  return PROJECT_ICON_CATEGORIES.map((category) => ({
    category,
    cells: cells.filter((cell) => cell.category === category),
  })).filter((group) => group.cells.length > 0);
}

function isSameGlyph(a: ProjectIcon, b: ProjectIcon) {
  if (a.type === "icon" && b.type === "icon") {
    return a.name === b.name;
  }
  if (a.type === "emoji" && b.type === "emoji") {
    return a.emoji === b.emoji;
  }
  return false;
}

/**
 * Lets people pick a project icon: an icon or an emoji on one of the pastel colors. Every pick
 * calls `onChange` at once, so the caller saves it; `onReset` goes back to the automatic icon.
 */
export function ProjectIconPicker({
  value,
  isCustom,
  onChange,
  onReset,
  disabled = false,
  size = "md",
  label,
  className,
}: {
  /** The icon shown now: the one picked, or the automatic one. */
  value: ProjectIcon;
  /** Whether `value` was picked by someone, so the reset button applies. */
  isCustom: boolean;
  onChange: (icon: ProjectIcon) => void;
  onReset?: () => void;
  disabled?: boolean;
  size?: ProjectIconTileSize;
  /** Names the button when the icon is not a project's, such as a saved view's. */
  label?: string;
  className?: string;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<PickerTab>(value.type);
  const [query, setQuery] = useState("");
  const groups = groupCells(tab, value.color, query);
  const searchLabel = intl.formatMessage(
    tab === "icon" ? projectIconPickerMessages.searchIcons : projectIconPickerMessages.searchEmojis,
  );

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setTab(value.type);
      setQuery("");
    }
  }

  function pickColor(color: ProjectIconColor) {
    if (color !== value.color) {
      onChange({ ...value, color });
    }
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        disabled={disabled}
        render={
          <button
            type="button"
            aria-label={label ?? intl.formatMessage(projectIconPickerMessages.triggerLabel)}
            className={cn(
              "relative touch-area rounded-xl transition-shadow focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring enabled:hover:ring-2 enabled:hover:ring-border disabled:cursor-not-allowed disabled:opacity-60",
              className,
            )}
          />
        }
      >
        <ProjectIconTile icon={value} size={size} />
      </PopoverTrigger>
      <PopoverContent align="start" padding="0" spacing="0" width="xl" overflow="hidden">
        <Tabs
          value={tab}
          onValueChange={(next) => {
            setTab(next as PickerTab);
            setQuery("");
          }}
        >
          <Box border="bottom" paddingX="2u">
            <TabsList variant="line">
              <TabsTrigger value="icon">
                {intl.formatMessage(projectIconPickerMessages.iconsTab)}
              </TabsTrigger>
              <TabsTrigger value="emoji">
                {intl.formatMessage(projectIconPickerMessages.emojisTab)}
              </TabsTrigger>
            </TabsList>
          </Box>
        </Tabs>

        <Box border="bottom" paddingX="2u" paddingY="1.5u">
          <RadioGroup
            aria-label={intl.formatMessage(projectIconPickerMessages.colorsLabel)}
            variant="inline"
            value={value.color}
            onValueChange={pickColor}
          >
            {PROJECT_ICON_COLORS.map((color) => {
              const label = intl.formatMessage(COLOR_MESSAGES[color]);
              return (
                <Tooltip key={color}>
                  <TooltipTrigger
                    render={
                      <RadioGroupOption
                        value={color}
                        aria-label={label}
                        render={
                          <button
                            style={projectIconSwatchStyle(color)}
                            className={cn(
                              "group flex size-6 items-center justify-center rounded-full ring-1 ring-black/5 outline-none transition-transform hover:scale-110 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 data-checked:ring-2 data-checked:ring-inset data-checked:ring-(--project-icon-fg) dark:ring-white/10 dark:data-checked:ring-(--project-icon-fg-dark)",
                              PROJECT_ICON_TILE_CLASS,
                            )}
                          >
                            <CheckIcon
                              weight="bold"
                              className="hidden size-3.5 group-data-checked:block"
                            />
                          </button>
                        }
                      />
                    }
                  />
                  <TooltipContent>{label}</TooltipContent>
                </Tooltip>
              );
            })}
          </RadioGroup>
        </Box>

        <Box border="bottom" paddingX="0.5u" paddingY="0.25u">
          <SearchField
            variant="plain"
            value={query}
            onValueChange={setQuery}
            label={searchLabel}
            placeholder={searchLabel}
          />
        </Box>

        <ScrollArea overscroll="contain" maxHeight="medium">
          <Box paddingX="1.5u" paddingY="1u">
            {groups.length === 0 ? (
              <Box
                tagName="p"
                paddingX="0.5u"
                paddingY="3u"
                textAlign="center"
                textSize="small"
                textTone="subtle"
              >
                {intl.formatMessage(projectIconPickerMessages.noResults, { query: query.trim() })}
              </Box>
            ) : (
              groups.map((group) => (
                <Box tagName="section" key={group.category} paddingY="0.5u">
                  <Box paddingX="0.5u" paddingBottom="0.5u">
                    <Title tagName="h3" typographyRole="label-title" tone="subtle">
                      {intl.formatMessage(CATEGORY_MESSAGES[group.category])}
                    </Title>
                  </Box>
                  <div className="grid grid-cols-9 gap-0.5">
                    {group.cells.map((cell) => {
                      const selected = isSameGlyph(cell.icon, value);
                      const Glyph =
                        cell.icon.type === "icon"
                          ? PROJECT_ICON_COMPONENTS[
                              cell.key as keyof typeof PROJECT_ICON_COMPONENTS
                            ]
                          : null;
                      return (
                        <Tooltip key={cell.key}>
                          <TooltipTrigger
                            render={
                              <button
                                type="button"
                                aria-label={cell.label}
                                aria-pressed={selected}
                                onClick={() => onChange(cell.icon)}
                                style={projectIconSwatchStyle(value.color)}
                                className={cn(
                                  "flex aspect-square items-center justify-center rounded-lg text-(--project-icon-fg) outline-none transition-colors hover:bg-accent-muted focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 dark:text-(--project-icon-fg-dark)",
                                  selected &&
                                    "bg-(--project-icon-bg) hover:bg-(--project-icon-bg) dark:bg-(--project-icon-bg-dark) dark:hover:bg-(--project-icon-bg-dark)",
                                )}
                              />
                            }
                          >
                            {Glyph ? (
                              <Glyph weight="fill" className="size-5" aria-hidden />
                            ) : (
                              <Text tagName="span" aria-hidden size="large" lineHeight="none">
                                {cell.key}
                              </Text>
                            )}
                          </TooltipTrigger>
                          <TooltipContent>{cell.label}</TooltipContent>
                        </Tooltip>
                      );
                    })}
                  </div>
                </Box>
              ))
            )}
          </Box>
        </ScrollArea>

        {isCustom && onReset ? (
          <Box display="flex" alignX="end" border="top" paddingX="1.5u" paddingY="1u">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onReset();
                setOpen(false);
              }}
            >
              {intl.formatMessage(projectIconPickerMessages.useDefault)}
            </Button>
          </Box>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
