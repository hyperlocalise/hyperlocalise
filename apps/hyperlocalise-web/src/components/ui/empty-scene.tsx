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
import { useState } from "react";
import { useIntl } from "react-intl";

import { contentLang } from "@/lib/i18n/content-language";
import { languageLetter, questionMark } from "@/lib/i18n/language-letters";
import { languageOfTheDay } from "@/lib/i18n/language-of-the-day";
import { cn } from "@/lib/primitives/cn";

type Scene = {
  image: string;
  /** Drawn over the unicorn. */
  front?: string;
  /** Where the unicorn is, when it isn't standing on the right. */
  unicorn?: string;
  /** Off when the unicorn isn't on the ground. */
  shadow?: boolean;
  /** Room for a letter of the language of the work. */
  letter?: SceneLetter;
};

type SceneLetter = {
  /** The same drawing with nothing in the bubble. */
  image: string;
  read: (locale: string) => string | null;
  x: number;
  y: number;
  fontSize: number;
  fontWeight: number;
};

const SCENES = {
  /** An open folder: files, releases. */
  files: { image: "/images/empty-scenes/files.svg" },
  /** A framed picture on an easel: screenshots. */
  pictures: { image: "/images/empty-scenes/pictures.svg" },
  /** Two speech bubbles in different scripts: projects, jobs. */
  languages: {
    image: "/images/empty-scenes/languages.svg",
    letter: {
      image: "/images/empty-scenes/languages-blank.svg",
      read: languageLetter,
      x: 78,
      y: 94.5,
      fontSize: 27,
      fontWeight: 500,
    },
  },
  /** A box of cards: dictionaries, translation memories, templates. */
  memory: { image: "/images/empty-scenes/memory.svg" },
  /** A globe on a stand: domains. */
  globe: { image: "/images/empty-scenes/globe.svg" },
  /** A bubble with a question mark: queries. */
  question: {
    image: "/images/empty-scenes/question.svg",
    letter: {
      image: "/images/empty-scenes/question-blank.svg",
      read: questionMark,
      x: 57,
      y: 69,
      fontSize: 40,
      fontWeight: 600,
    },
  },
  /** A speech bubble: a new chat. */
  hello: { image: "/images/empty-scenes/hello.svg" },
  /** Asleep on a cloud: everything is done. */
  rest: {
    image: "/images/empty-scenes/rest.svg",
    front: "/images/empty-scenes/rest-front.svg",
    unicorn: "translate(82 22) scale(1.35) rotate(-6 40 40)",
    shadow: false,
  },
  /** A magnifying glass with nothing in it: a search or filters found nothing (`NothingFound`). */
  search: { image: "/images/empty-scenes/search.svg" },
  /** A signpost: page not found. */
  lost: {
    image: "/images/empty-scenes/lost.svg",
    // Turned round, to look at the sign.
    unicorn: "translate(232 26) scale(-1.5 1.5)",
  },
  /** Two bubbles whose plug came out: the person is offline. */
  offline: { image: "/images/empty-scenes/offline.svg" },
  /** A sleeping cloud with a plaster: our servers don't answer. */
  outage: { image: "/images/empty-scenes/outage.svg" },
  /** The plug is back in. */
  back: { image: "/images/empty-scenes/back.svg" },
} satisfies Record<string, Scene>;

export type EmptySceneName = keyof typeof SCENES;

const UNICORN = "/images/unicorn.svg";

/** Pictures by address, once they are in memory. */
const inMemory = new Map<string, string>();

/**
 * Loads the pictures of scenes that are shown when nothing can be loaded any more. The browser's own
 * cache asks the server before it uses a picture again, so it is no help offline.
 */
export async function keepScenesInMemory(scenes: readonly EmptySceneName[]) {
  const images = [UNICORN, ...scenes.map((scene) => SCENES[scene].image)];
  await Promise.all(
    images.map(async (image) => {
      if (inMemory.has(image)) return;
      const response = await fetch(image);
      if (response.ok) inMemory.set(image, URL.createObjectURL(await response.blob()));
    }),
  );
}

const STANDING = "translate(110 26) scale(1.5)";

const address = (image: string) => inMemory.get(image) ?? image;

/** Letters that hang below the line, so they go a little higher in the bubble. */
const HANGING_LETTERS: ReadonlySet<string> = new Set(["ع"]);

/** The bubble with a letter of one of `locales`, or as it was drawn when they have none. */
function SceneWithLetter({
  image,
  letter,
  locales,
}: {
  image: string;
  letter: SceneLetter;
  locales: readonly string[];
}) {
  const { timeZone } = useIntl();
  const [now] = useState(() => Date.now());
  const locale = languageOfTheDay({
    locales: locales.filter((candidate) => letter.read(candidate)),
    now,
    timeZone,
  });
  const text = locale && letter.read(locale);
  if (!text) return <image href={address(image)} width="240" height="150" />;

  return (
    <>
      <image href={address(letter.image)} width="240" height="150" />
      <text
        x={letter.x}
        y={HANGING_LETTERS.has(text) ? letter.y - 5 : letter.y}
        lang={contentLang(locale)}
        fontSize={letter.fontSize}
        fontWeight={letter.fontWeight}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#320140"
      >
        {text}
      </text>
    </>
  );
}

/**
 * The unicorn beside the thing that is missing, above the title of an `Empty`. It is decorative, so
 * the title must say everything. It arrives once and then stands still: movement and the rainbow
 * belong to agents at work (`AgentLoader`), and the face alone means AI (`UnicornIcon`).
 */
export function EmptyScene({
  scene,
  size = "default",
  locales = [],
}: {
  scene: EmptySceneName;
  /** `small` fits narrow panels. Defaults to `default`, for pages. */
  size?: "default" | "small";
  /**
   * The project's languages. `languages` then shows a letter from one of them and `question` its
   * question mark. Several languages take turns, one a day.
   */
  locales?: readonly string[];
}) {
  const { image, front, unicorn = STANDING, shadow = true, letter }: Scene = SCENES[scene];

  return (
    <svg
      viewBox="0 0 240 150"
      aria-hidden="true"
      data-slot="empty-scene"
      data-scene={scene}
      className={cn("h-auto max-w-full shrink-0", size === "small" ? "w-44" : "w-60")}
    >
      <g className="animate-in duration-enter ease-out-quint fade-in-0">
        {letter && locales.length > 0 ? (
          <SceneWithLetter image={image} letter={letter} locales={locales} />
        ) : (
          <image href={address(image)} width="240" height="150" />
        )}
      </g>
      <g className="animate-in duration-progress ease-out-quint fade-in-0 motion-safe:slide-in-from-right-5">
        {shadow ? (
          <ellipse cx="168" cy="128" rx="44" ry="5" fill="#7C6F86" fillOpacity="0.16" />
        ) : null}
        <image href={address(UNICORN)} width="80" height="80" transform={unicorn} />
      </g>
      {front ? (
        <image
          href={address(front)}
          width="240"
          height="150"
          className="animate-in duration-enter ease-out-quint fade-in-0"
        />
      ) : null}
    </svg>
  );
}
