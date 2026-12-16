"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "../ui/Icon";

export function NavigationDrawer({
  label,
  children,
}: {
  label: string;
  children: (close: () => void) => ReactNode;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  function close() {
    dialog.current?.close();
  }

  useEffect(() => {
    const breakpoint = matchMedia("(min-width: 64rem)");
    function onResize() {
      if (breakpoint.matches) close();
    }
    breakpoint.addEventListener("change", onResize);
    return () => breakpoint.removeEventListener("change", onResize);
  }, []);

  return (
    <div className="navigation-drawer-trigger">
      <button
        className="nav-icon"
        type="button"
        aria-label="Open navigation"
        aria-expanded={open}
        aria-controls={id}
        aria-haspopup="dialog"
        ref={trigger}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        <Icon name="menu" />
      </button>
      <dialog
        id={id}
        ref={dialog}
        className="navigation-drawer"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        aria-labelledby={id + "-title"}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        onClose={() => {
          setOpen(false);
          trigger.current?.focus({ preventScroll: true });
        }}
      >
        <div className="navigation-drawer-panel">
          <div className="navigation-drawer-heading">
            <h2 id={id + "-title"}>{label}</h2>
            <button
              className="nav-icon"
              type="button"
              aria-label="Close navigation"
              onClick={close}
            >
              <Icon name="close" />
            </button>
          </div>
          {children(close)}
        </div>
      </dialog>
    </div>
  );
}
