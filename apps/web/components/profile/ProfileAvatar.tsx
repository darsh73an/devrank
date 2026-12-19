"use client";
import { useState, type ReactNode } from "react";

export function ProfileAvatar({
  imageUrl,
  children,
}: {
  imageUrl?: string | null;
  children: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  if (!imageUrl || failed) return children;
  // Keep the reserved tile neutral until the Clerk image resolves.
  return (
    <img
      src={imageUrl}
      alt=""
      width={80}
      height={80}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="absolute inset-0 size-full object-cover"
    />
  );
}
