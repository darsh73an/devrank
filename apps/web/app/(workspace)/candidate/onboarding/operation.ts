import { useRef, useState } from "react";
import type { ActionResult } from "../../../../lib/candidate-action";

export function useOperation() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();

  async function execute<T>(
    action: () => Promise<ActionResult<T>>,
    onSuccess: (data: T) => string | void,
  ) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      const result = await action();
      if ("error" in result) {
        setMessage({ error: true, text: result.error });
        return result;
      }
      const text = onSuccess(result.data);
      if (text) setMessage({ error: false, text });
      return result;
    } catch {
      setMessage({
        error: true,
        text: "A connection error interrupted this request. Refresh and try again.",
      });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { busy, message, setMessage, execute };
}

export type Operation = ReturnType<typeof useOperation>;
