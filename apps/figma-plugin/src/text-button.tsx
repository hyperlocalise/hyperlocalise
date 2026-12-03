import type { ComponentChildren } from "preact";

export type TextButtonProps = {
  children: ComponentChildren;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
};

/** Low-emphasis action styled as text. A real button, so it is keyboard reachable. */
export function TextButton({
  children,
  onClick,
  disabled = false,
  danger = false,
}: TextButtonProps) {
  return (
    <button
      type="button"
      className={danger ? "textButton textButtonDanger" : "textButton"}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
