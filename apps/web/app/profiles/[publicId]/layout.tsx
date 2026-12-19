import { PublicFooter } from "../../../components/nav/PublicFooter";
import { PublicNav } from "../../../components/nav/PublicNav";
import type { ReactNode } from "react";

export default function PublicProfileLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-svh flex-col">
      <PublicNav variant="shared" />
      <div className="grow">{children}</div>
      <PublicFooter />
    </div>
  );
}
