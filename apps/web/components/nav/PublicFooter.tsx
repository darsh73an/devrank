import Link from "./GuardedLink";
import { Brand } from "./Brand";

export function PublicFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="site-container flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-5">
        <Brand />
        <Link className="nav-link" href="/methodology">
          Scoring methodology and limitations
        </Link>
        <p className="text-xs text-foreground-muted">
          © {new Date().getFullYear()} DevRank
        </p>
      </div>
    </footer>
  );
}
