import Link from "./GuardedLink";

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="DevRank home">
      <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="var(--color-mark)" />
        <path
          d="M8 23V9h6a7 7 0 0 1 0 14H8Zm13-7 4 7"
          fill="none"
          stroke="white"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      DevRank
    </Link>
  );
}
