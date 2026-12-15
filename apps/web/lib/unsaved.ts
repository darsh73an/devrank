"use client";

import { useCallback, useEffect, useRef } from "react";

const prompts = new Set<() => boolean>();
export function allowNavigation() {
  return (
    !Array.from(prompts).some((check) => check()) ||
    window.confirm("Discard your unsaved changes?")
  );
}

export function useUnsavedChanges(check: () => boolean) {
  const latest = useRef(check);
  useEffect(() => {
    latest.current = check;
  }, [check]);
  useEffect(() => {
    const dirty = () => latest.current();
    function unload(event: BeforeUnloadEvent) {
      if (dirty()) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    function traverse(event: Event) {
      if (
        (event as Event & { navigationType?: string }).navigationType ===
          "traverse" &&
        event.cancelable &&
        dirty() &&
        !window.confirm("Discard your unsaved changes?")
      )
        event.preventDefault();
    }
    const navigation = (window as Window & { navigation?: EventTarget })
      .navigation;
    prompts.add(dirty);
    window.addEventListener("beforeunload", unload);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      prompts.delete(dirty);
      window.removeEventListener("beforeunload", unload);
      navigation?.removeEventListener("navigate", traverse);
    };
  }, []);
}

function snapshot(form: HTMLFormElement) {
  return JSON.stringify(
    Array.from(new FormData(form), ([key, value]) => [
      key,
      typeof value === "string"
        ? value
        : [value.name, value.size, value.name && value.lastModified],
    ]),
  );
}

export function useFormChanges() {
  const form = useRef<HTMLFormElement | null>(null);
  const saved = useRef("");
  const markSaved = useCallback(() => {
    if (form.current) saved.current = snapshot(form.current);
  }, []);
  const ref = useCallback(
    (node: HTMLFormElement | null) => {
      form.current = node;
      markSaved();
    },
    [markSaved],
  );
  const isDirty = () =>
    !!form.current && snapshot(form.current) !== saved.current;
  useUnsavedChanges(isDirty);
  const capture = () => {
    const submitted = form.current && snapshot(form.current);
    return () => {
      if (submitted !== null) saved.current = submitted;
    };
  };
  return { ref, markSaved, capture, isDirty };
}
