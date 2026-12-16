import { useRef, useState } from "react";
import { notify } from "../components/ui/Toast";
import type { ActionResult } from "./authenticated-action";

let pendingRequests = 0;
function showPendingRequest() {
  pendingRequests++;
  const dismiss = notify("loading", "Request in progress…");
  return () => {
    if (--pendingRequests === 0) dismiss();
  };
}

export function useOperation({ inline = false }: { inline?: boolean } = {}) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();

  async function execute<T>(
    action: () => Promise<ActionResult<T>>,
    onSuccess: (data: T) => string | void,
  ): Promise<ActionResult<T> | undefined> {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage(undefined);
    let dismiss: (() => void) | undefined;
    const timer = inline
      ? undefined
      : window.setTimeout(() => {
          dismiss = showPendingRequest();
        }, 500);
    try {
      const result = await action();
      if ("error" in result) {
        if (!inline) notify("error", result.error);
        setMessage({ error: true, text: result.error });
        return result;
      }
      const text = onSuccess(result.data);
      if (text) {
        if (!inline) notify("success", text);
        setMessage({ error: false, text });
      }
      return result;
    } catch {
      const text =
        "A connection error interrupted this request. Refresh and try again.";
      if (!inline) notify("error", text);
      setMessage({ error: true, text });
      return { error: text, status: 0 };
    } finally {
      window.clearTimeout(timer);
      dismiss?.();
      lock.current = false;
      setBusy(false);
    }
  }

  return { busy, message, setMessage, execute };
}

export type Operation = ReturnType<typeof useOperation>;
