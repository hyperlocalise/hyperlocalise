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
import { cn } from "@/lib/primitives/cn";

type Scene = {
  image: string;
  /** Drawn over the unicorn. */
  front?: string;
  /** Where the unicorn is, when it isn't standing on the right. */
  unicorn?: string;
  /** Off when the unicorn isn't on the ground. */
  shadow?: boolean;
};

const SCENES = {
  /** An open folder: files, releases. */
  files: { image: "/images/empty-scenes/files.svg" },
  /** A framed picture on an easel: screenshots. */
  pictures: { image: "/images/empty-scenes/pictures.svg" },
  /** Two speech bubbles in different scripts: projects, jobs. */
  languages: { image: "/images/empty-scenes/languages.svg" },
  /** A box of cards: dictionaries, translation memories, templates. */
  memory: { image: "/images/empty-scenes/memory.svg" },
  /** A globe on a stand: domains. */
  globe: { image: "/images/empty-scenes/globe.svg" },
  /** A bubble with a question mark: queries. */
  question: { image: "/images/empty-scenes/question.svg" },
  /** A speech bubble: a new chat. */
  hello: { image: "/images/empty-scenes/hello.svg" },
  /** Asleep on a cloud: everything is done. */
  rest: {
    image: "/images/empty-scenes/rest.svg",
    front: "/images/empty-scenes/rest-front.svg",
    unicorn: "translate(82 22) scale(1.35) rotate(-6 40 40)",
    shadow: false,
  },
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
  const addresses = [UNICORN, ...scenes.map((scene) => SCENES[scene].image)];
  await Promise.all(
    addresses.map(async (address) => {
      if (inMemory.has(address)) return;
      const response = await fetch(address);
      if (response.ok) inMemory.set(address, URL.createObjectURL(await response.blob()));
    }),
  );
}

const STANDING = "translate(110 26) scale(1.5)";

/**
 * The unicorn beside the thing that is missing, above the title of an `Empty`. It is decorative, so
 * the title must say everything. It arrives once and then stands still: movement and the rainbow
 * belong to agents at work (`AgentLoader`), and the face alone means AI (`UnicornIcon`).
 */
export function EmptyScene({
  scene,
  size = "default",
}: {
  scene: EmptySceneName;
  /** `small` fits narrow panels. Defaults to `default`, for pages. */
  size?: "default" | "small";
}) {
  const { image, front, unicorn = STANDING, shadow = true }: Scene = SCENES[scene];

  return (
    <svg
      viewBox="0 0 240 150"
      aria-hidden="true"
      data-slot="empty-scene"
      data-scene={scene}
      className={cn("h-auto max-w-full shrink-0", size === "small" ? "w-44" : "w-60")}
    >
      <image
        href={inMemory.get(image) ?? image}
        width="240"
        height="150"
        className="animate-in duration-enter ease-out-quint fade-in-0"
      />
      <g className="animate-in duration-progress ease-out-quint fade-in-0 motion-safe:slide-in-from-right-5">
        {shadow ? (
          <ellipse cx="168" cy="128" rx="44" ry="5" fill="#7C6F86" fillOpacity="0.16" />
        ) : null}
        <image href={inMemory.get(UNICORN) ?? UNICORN} width="80" height="80" transform={unicorn} />
      </g>
      {front ? (
        <image
          href={front}
          width="240"
          height="150"
          className="animate-in duration-enter ease-out-quint fade-in-0"
        />
      ) : null}
    </svg>
  );
}
