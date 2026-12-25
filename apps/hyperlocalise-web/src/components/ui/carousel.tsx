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
import useEmblaCarousel, { type UseEmblaCarouselType } from "embla-carousel-react";
import { FormattedMessage, useIntl } from "react-intl";

import { useDirection } from "@/components/ui/direction";
import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";
import { Button } from "@/components/ui/button";
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { carouselMessages } from "@/components/ui/carousel.messages";

type CarouselApi = UseEmblaCarouselType[1];
type UseCarouselParameters = Parameters<typeof useEmblaCarousel>;
type CarouselOptions = UseCarouselParameters[0];
type CarouselPlugin = UseCarouselParameters[1];

type CarouselProps = {
  opts?: CarouselOptions;
  plugins?: CarouselPlugin;
  orientation?: "horizontal" | "vertical";
  setApi?: (api: CarouselApi) => void;
  /** Map vertical wheel movement to slides. Horizontal trackpad swipes always scroll. */
  scrollOnWheel?: boolean;
};

type CarouselContextProps = {
  carouselRef: ReturnType<typeof useEmblaCarousel>[0];
  api: ReturnType<typeof useEmblaCarousel>[1];
  scrollPrev: () => void;
  scrollNext: () => void;
  canScrollPrev: boolean;
  canScrollNext: boolean;
} & CarouselProps;

const CarouselContext = React.createContext<CarouselContextProps | null>(null);

function useCarousel() {
  const context = React.useContext(CarouselContext);

  if (!context) {
    throw new Error("useCarousel must be used within a <Carousel />");
  }

  return context;
}

const WHEEL_COOLDOWN_MS = 320;

/**
 * Slides that people move through one at a time, such as screenshots. It hides what isn't on screen,
 * so put things people need to compare in a `Grid`.
 */
function Carousel({
  orientation = "horizontal",
  opts,
  setApi,
  plugins,
  scrollOnWheel = false,
  children,
  ...props
}: WithoutStyling<React.ComponentProps<"div">> & CarouselProps) {
  const direction = useDirection();
  const isRtl = (opts?.direction ?? direction) === "rtl";
  const [carouselRef, api] = useEmblaCarousel(
    {
      direction,
      ...opts,
      axis: orientation === "horizontal" ? "x" : "y",
    },
    plugins,
  );
  const [canScrollPrev, setCanScrollPrev] = React.useState(false);
  const [canScrollNext, setCanScrollNext] = React.useState(false);

  const onSelect = React.useCallback((api: CarouselApi) => {
    if (!api) return;
    setCanScrollPrev(api.canScrollPrev());
    setCanScrollNext(api.canScrollNext());
  }, []);

  const scrollPrev = React.useCallback(() => {
    api?.scrollPrev();
  }, [api]);

  const scrollNext = React.useCallback(() => {
    api?.scrollNext();
  }, [api]);

  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === (isRtl ? "ArrowRight" : "ArrowLeft")) {
        event.preventDefault();
        scrollPrev();
      } else if (event.key === (isRtl ? "ArrowLeft" : "ArrowRight")) {
        event.preventDefault();
        scrollNext();
      }
    },
    [isRtl, scrollPrev, scrollNext],
  );

  React.useEffect(() => {
    if (!api || !setApi) return;
    setApi(api);
  }, [api, setApi]);

  React.useEffect(() => {
    if (!api) return;
    onSelect(api);
    api.on("reInit", onSelect);
    api.on("select", onSelect);

    return () => {
      api?.off("reInit", onSelect);
      api?.off("select", onSelect);
    };
  }, [api, onSelect]);

  React.useEffect(() => {
    if (!api) return;

    const viewport = api.rootNode();
    let lockedUntil = 0;

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) {
        return;
      }

      const horizontalIntent = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (!horizontalIntent && !scrollOnWheel) {
        return;
      }

      const delta = horizontalIntent ? event.deltaX : event.deltaY;
      if (delta === 0) {
        return;
      }

      // Scrolling left goes forward in right-to-left text.
      const goingNext = horizontalIntent && isRtl ? delta < 0 : delta > 0;
      if (goingNext ? !api.canScrollNext() : !api.canScrollPrev()) {
        return;
      }

      event.preventDefault();
      const now = Date.now();
      if (now < lockedUntil) {
        return;
      }

      lockedUntil = now + WHEEL_COOLDOWN_MS;
      if (goingNext) {
        api.scrollNext();
      } else {
        api.scrollPrev();
      }
    };

    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, [api, isRtl, scrollOnWheel]);

  const intl = useIntl();

  return (
    <CarouselContext.Provider
      value={{
        carouselRef,
        api: api,
        opts,
        orientation: orientation || (opts?.axis === "y" ? "vertical" : "horizontal"),
        scrollPrev,
        scrollNext,
        canScrollPrev,
        canScrollNext,
      }}
    >
      <div
        onKeyDownCapture={handleKeyDown}
        role="region"
        aria-roledescription={intl.formatMessage(carouselMessages.regionRoleDescription)}
        {...withoutLayoutOverrides(props)}
        data-slot="carousel"
        className="relative min-w-0"
      >
        {children}
      </div>
    </CarouselContext.Provider>
  );
}

function CarouselContent(props: WithoutStyling<React.ComponentProps<"div">>) {
  const { carouselRef, orientation } = useCarousel();

  return (
    <div
      ref={carouselRef}
      className="overflow-hidden overscroll-x-contain"
      data-slot="carousel-content"
    >
      <div
        {...withoutLayoutOverrides(props)}
        className={cn(
          "flex cursor-grab active:cursor-grabbing",
          orientation === "horizontal" ? "-ms-4" : "-mt-4 flex-col",
        )}
      />
    </div>
  );
}

const itemWidthClassNames = {
  full: "basis-full",
  /** As wide as a card, so the edge of the next one shows. */
  card: "basis-[min(20.5rem,calc(100%-1.5rem))] sm:basis-[22.5rem] lg:basis-[24.5rem]",
} as const;

type CarouselItemProps = WithoutStyling<React.ComponentProps<"div">> & {
  width?: keyof typeof itemWidthClassNames;
};

function CarouselItem({ width = "full", ...props }: CarouselItemProps) {
  const { orientation } = useCarousel();
  const intl = useIntl();

  return (
    <div
      role="group"
      aria-roledescription={intl.formatMessage(carouselMessages.slideRoleDescription)}
      {...withoutLayoutOverrides(props)}
      data-slot="carousel-item"
      className={cn(
        "min-w-0 shrink-0 grow-0",
        itemWidthClassNames[width],
        orientation === "horizontal" ? "ps-4" : "pt-4",
      )}
    />
  );
}

type CarouselButtonProps = WithoutStyling<React.ComponentProps<typeof Button>> & {
  /** `sides` floats beside the slides, so leave room there. `inline` sits where it is written. */
  placement?: "sides" | "inline";
};

/** Puts an arrow beside the slides, and turns it when they run downwards. */
function CarouselArrow({
  placement,
  side,
  children,
}: {
  placement: "sides" | "inline";
  side: "start" | "end";
  children: React.ReactNode;
}) {
  const { orientation } = useCarousel();
  return (
    <div
      className={cn(
        "flex",
        orientation === "vertical" && "rotate-90",
        placement === "sides" &&
          (orientation === "horizontal"
            ? cn("absolute top-1/2 -translate-y-1/2", side === "start" ? "-start-12" : "-end-12")
            : cn(
                "absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2",
                side === "start" ? "-top-12" : "-bottom-12",
              )),
      )}
    >
      {children}
    </div>
  );
}

function CarouselPrevious({
  placement = "sides",
  variant = "outline",
  size = "icon-sm",
  ...props
}: CarouselButtonProps) {
  const { scrollPrev, canScrollPrev } = useCarousel();

  return (
    <CarouselArrow placement={placement} side="start">
      <Button
        disabled={!canScrollPrev}
        onClick={scrollPrev}
        {...withoutLayoutOverrides(props)}
        data-slot="carousel-previous"
        variant={variant}
        size={size}
        shape="pill"
      >
        <ArrowLeftIcon className="rtl:rotate-180" />
        <span className="sr-only">
          <FormattedMessage {...carouselMessages.previousSlide} />
        </span>
      </Button>
    </CarouselArrow>
  );
}

function CarouselNext({
  placement = "sides",
  variant = "outline",
  size = "icon-sm",
  ...props
}: CarouselButtonProps) {
  const { scrollNext, canScrollNext } = useCarousel();

  return (
    <CarouselArrow placement={placement} side="end">
      <Button
        disabled={!canScrollNext}
        onClick={scrollNext}
        {...withoutLayoutOverrides(props)}
        data-slot="carousel-next"
        variant={variant}
        size={size}
        shape="pill"
      >
        <ArrowRightIcon className="rtl:rotate-180" />
        <span className="sr-only">
          <FormattedMessage {...carouselMessages.nextSlide} />
        </span>
      </Button>
    </CarouselArrow>
  );
}

export {
  type CarouselApi,
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
  useCarousel,
};
