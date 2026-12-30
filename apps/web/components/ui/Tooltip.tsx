"use client";

import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type HTMLAttributes,
} from "react";
import { createPortal } from "react-dom";

export function Tooltip({
  text,
  children,
  focusable = true,
  disabled = false,
}: {
  text: string;
  children: ReactElement<HTMLAttributes<HTMLElement>>;
  focusable?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  const trigger = useRef<HTMLSpanElement>(null);
  const [point, setPoint] = useState<{
    left: number;
    top: number;
    above: boolean;
  }>();
  function show() {
    if (disabled) return;
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(240, window.innerWidth - 24);
    const above = rect.top > 100;
    setPoint({
      left: Math.max(12, Math.min(rect.left, innerWidth - width - 12)),
      top: above ? rect.top : rect.bottom,
      above,
    });
  }
  const visible = !!point;
  useEffect(() => {
    if (!visible) return;
    function close() {
      setPoint(undefined);
    }
    function outside(event: PointerEvent) {
      if (!trigger.current?.contains(event.target as Node)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [visible]);
  return (
    <span
      ref={trigger}
      className="inline-flex max-w-full rounded"
      onFocus={show}
      onBlur={() => setPoint(undefined)}
      onPointerEnter={show}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setPoint(undefined);
      }}
      onClick={show}
    >
      {cloneElement(children, {
        "aria-describedby": [children.props["aria-describedby"], id]
          .filter(Boolean)
          .join(" "),
        ...(focusable ? { tabIndex: 0 } : {}),
      })}
      {(!point || disabled) && (
        <span hidden id={id}>
          {text}
        </span>
      )}
      {point &&
        !disabled &&
        createPortal(
          <span
            role="tooltip"
            id={id}
            style={{
              left: point.left,
              top: point.top,
              transform: point.above ? "translateY(-100%)" : undefined,
            }}
            className="fixed z-[110] w-60 max-w-[calc(100vw-24px)] rounded-lg border border-line bg-foreground px-3 py-2 text-xs font-normal text-surface shadow-[var(--shadow-raised)]"
          >
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
}

export function TooltipLabel({ label, text }: { label: string; text: string }) {
  return (
    <Tooltip text={text}>
      <span>{label}</span>
    </Tooltip>
  );
}
