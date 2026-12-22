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
import { useIntl } from "react-intl";

import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";

import { cn } from "@/lib/primitives/cn";

import { useTouchPrimary } from "@/components/ui/use-has-primary-touch";
import { scrollAreaMessages } from "@/components/ui/scroll-area.messages";

type Mask = {
  top: boolean;
  bottom: boolean;
  start: boolean;
  end: boolean;
};

export type ScrollAreaContextProps = {
  isTouch: boolean;
  type: "auto" | "always" | "scroll" | "hover";
};

const ScrollAreaContext = React.createContext<ScrollAreaContextProps>({
  isTouch: false,
  type: "hover",
});

const ScrollArea = React.forwardRef<
  React.ComponentRef<typeof ScrollAreaPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root> & {
    type?: "auto" | "always" | "scroll" | "hover";
    viewportClassName?: string;
    /**
     * `maskHeight` is the height of the mask in pixels.
     * pass `0` to disable the mask
     * @default 30
     */
    maskHeight?: number;
    maskClassName?: string;
  }
>(
  (
    {
      className,
      children,
      type = "hover",
      maskHeight = 30,
      maskClassName,
      viewportClassName,
      ...props
    },
    ref,
  ) => {
    const [showMask, setShowMask] = React.useState<Mask>({
      top: false,
      bottom: false,
      start: false,
      end: false,
    });

    const viewportRef = React.useRef<HTMLDivElement>(null);
    const isTouch = useTouchPrimary();
    const intl = useIntl();
    const touchRootProps = props as React.HTMLAttributes<HTMLDivElement>;
    const touchRootRef = ref as React.Ref<HTMLDivElement>;

    const checkScrollability = React.useCallback(() => {
      const element = viewportRef.current;
      if (!element) return;

      const { scrollTop, scrollLeft, scrollWidth, clientWidth, scrollHeight, clientHeight } =
        element;
      setShowMask((prev) => ({
        ...prev,
        top: scrollTop > 0,
        bottom: scrollTop + clientHeight < scrollHeight - 1,
        // scrollLeft counts down from 0 in right-to-left text.
        start: Math.abs(scrollLeft) > 0,
        end: Math.abs(scrollLeft) + clientWidth < scrollWidth - 1,
      }));
    }, []);

    React.useEffect(() => {
      if (typeof window === "undefined") return;

      const element = viewportRef.current;
      if (!element) return;

      const controller = new AbortController();
      const { signal } = controller;

      const resizeObserver = new ResizeObserver(checkScrollability);
      resizeObserver.observe(element);

      element.addEventListener("scroll", checkScrollability, { signal });
      window.addEventListener("resize", checkScrollability, { signal });

      // Run an initial check whenever dependencies change (including pointer mode)
      checkScrollability();

      return () => {
        controller.abort();
        resizeObserver.disconnect();
      };
    }, [checkScrollability, isTouch]);

    return (
      <ScrollAreaContext.Provider value={{ isTouch, type }}>
        {isTouch ? (
          <div
            ref={touchRootRef}
            {...touchRootProps}
            role="group"
            data-slot="scroll-area"
            aria-roledescription={intl.formatMessage(scrollAreaMessages.roleDescription)}
            className={cn("relative overflow-hidden", className)}
          >
            <div
              ref={viewportRef}
              className={cn("size-full overflow-auto", viewportClassName)}
              tabIndex={0}
            >
              {children}
            </div>
            {maskHeight > 0 && (
              <ScrollMask showMask={showMask} className={maskClassName} maskHeight={maskHeight} />
            )}
          </div>
        ) : (
          <ScrollAreaPrimitive.Root
            ref={ref}
            data-slot="scroll-area"
            className={cn("relative overflow-hidden", className)}
            {...props}
          >
            <ScrollAreaPrimitive.Viewport
              ref={viewportRef}
              data-slot="scroll-area-viewport"
              className={cn("focus-ring size-full rounded-[inherit]", viewportClassName)}
            >
              {children}
            </ScrollAreaPrimitive.Viewport>
            <ScrollBar />
            <ScrollAreaPrimitive.Corner />
            {maskHeight > 0 && (
              <ScrollMask showMask={showMask} className={maskClassName} maskHeight={maskHeight} />
            )}
          </ScrollAreaPrimitive.Root>
        )}
      </ScrollAreaContext.Provider>
    );
  },
);

ScrollArea.displayName = ScrollAreaPrimitive.Root.displayName;

const ScrollBar = React.forwardRef<
  React.ComponentRef<typeof ScrollAreaPrimitive.Scrollbar>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Scrollbar>
>(({ className, orientation = "vertical", ...props }, ref) => {
  const { isTouch, type } = React.useContext(ScrollAreaContext);

  if (isTouch) return null;

  return (
    <ScrollAreaPrimitive.Scrollbar
      ref={ref}
      orientation={orientation}
      data-slot="scroll-area-scrollbar"
      className={cn(
        "hover:bg-muted flex touch-none p-px transition-[background-color,opacity] duration-feedback ease-out-quint select-none",
        orientation === "vertical" && "h-full w-2.5 border-s border-s-transparent",
        orientation === "horizontal" && "h-2.5 flex-col border-t border-t-transparent px-1 pe-1.25",
        type === "hover" && "opacity-0 data-[hovering]:opacity-100",
        type === "scroll" && "opacity-0 data-[scrolling]:opacity-100",
        className,
      )}
      {...props}
    >
      <ScrollAreaPrimitive.Thumb
        data-slot="scroll-area-thumb"
        className={cn(
          "bg-border relative flex-1 rounded-full transition-[scale]",
          orientation === "vertical" && "my-1 active:scale-y-95",
          orientation === "horizontal" && "active:scale-x-98",
        )}
      />
    </ScrollAreaPrimitive.Scrollbar>
  );
});

ScrollBar.displayName = ScrollAreaPrimitive.Scrollbar.displayName;

const ScrollMask = ({
  showMask,
  maskHeight,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  showMask: Mask;
  maskHeight: number;
}) => {
  return (
    <>
      <div
        {...props}
        aria-hidden="true"
        style={
          {
            "--top-fade-height": showMask.top ? `${maskHeight}px` : "0px",
            "--bottom-fade-height": showMask.bottom ? `${maskHeight}px` : "0px",
          } as React.CSSProperties
        }
        className={cn(
          "pointer-events-none absolute inset-0 z-10",
          "before:absolute before:inset-x-0 before:top-0 before:transition-[height,opacity] before:duration-move before:content-['']",
          "after:absolute after:inset-x-0 after:bottom-0 after:transition-[height,opacity] after:duration-move after:content-['']",
          "before:h-(--top-fade-height) after:h-(--bottom-fade-height)",
          showMask.top ? "before:opacity-100" : "before:opacity-0",
          showMask.bottom ? "after:opacity-100" : "after:opacity-0",
          "before:from-background before:bg-gradient-to-b before:to-transparent",
          "after:from-background after:bg-gradient-to-t after:to-transparent",
          className,
        )}
      />
      <div
        {...props}
        aria-hidden="true"
        style={
          {
            "--start-fade-width": showMask.start ? `${maskHeight}px` : "0px",
            "--end-fade-width": showMask.end ? `${maskHeight}px` : "0px",
          } as React.CSSProperties
        }
        className={cn(
          "pointer-events-none absolute inset-0 z-10",
          "before:absolute before:inset-y-0 before:start-0 before:transition-[width,opacity] before:duration-move before:content-['']",
          "after:absolute after:inset-y-0 after:end-0 after:transition-[width,opacity] after:duration-move after:content-['']",
          "before:w-(--start-fade-width) after:w-(--end-fade-width)",
          showMask.start ? "before:opacity-100" : "before:opacity-0",
          showMask.end ? "after:opacity-100" : "after:opacity-0",
          "before:from-background before:bg-gradient-to-r rtl:before:bg-gradient-to-l before:to-transparent",
          "after:from-background after:bg-gradient-to-l rtl:after:bg-gradient-to-r after:to-transparent",
          className,
        )}
      />
    </>
  );
};

export { ScrollArea, ScrollBar };
