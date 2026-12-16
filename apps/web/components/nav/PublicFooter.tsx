import Link from "./GuardedLink";
import { Brand } from "./Brand";

export function PublicFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="site-container flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-5">
        <Brand />
        <nav
          className="flex flex-wrap items-center gap-x-2"
          aria-label="Footer navigation"
        >
          <Link className="nav-link" href="/methodology">
            Methodology
          </Link>
          <Link className="nav-link" href="/contact">
            Contact and support
          </Link>
        </nav>
        <p className="text-xs text-foreground-muted">
          © {new Date().getFullYear()} DevRank
        </p>
      </div>
    </footer>
  );
}
