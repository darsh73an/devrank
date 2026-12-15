"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Alert, Button } from "../../../../components/ui";

export function SettingsLoadError() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-3">
      <Alert variant="error">This section could not load. Try again.</Alert>
      <Button
        variant="secondary"
        loading={pending}
        onClick={() => startTransition(() => router.refresh())}
      >
        Try again
      </Button>
    </div>
  );
}
