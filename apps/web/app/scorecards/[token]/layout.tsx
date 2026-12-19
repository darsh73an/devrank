import { PublicFooter } from "../../../components/nav/PublicFooter";
import { PublicNav } from "../../../components/nav/PublicNav";

export default function ScorecardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-svh flex-col">
      <PublicNav variant="shared" />
      <div className="grow">{children}</div>
      <PublicFooter />
    </div>
  );
}
