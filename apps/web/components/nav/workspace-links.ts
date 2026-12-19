import type { UserRole } from "@devrank/contracts";
import type { IconName } from "../ui/Icon";
import {
  getWorkspaceQuery,
  tabs,
  tabTitles,
  workspacePath,
  workspaceUrl,
  type Tab,
} from "../../app/(workspace)/recruiter/dashboard/queries";

export const roleLabels = {
  candidate: "Candidate",
  recruiter: "Recruiter",
  admin: "Admin",
} satisfies Record<UserRole, string>;

type Destination = {
  href: string;
  label: string;
  icon: IconName;
  current?: "page" | "location";
};

const recruiterIcons: Record<Tab, IconName> = {
  jobs: "briefcase",
  discovery: "search",
  pipeline: "pipeline",
  calibration: "chart",
};

function currentPath(path: string, href: string, nested = true) {
  if (path === href) return "page";
  if (nested && path.startsWith(href + "/")) return "location";
}

export function workspaceLinks(
  role: UserRole,
  path: string,
  search: Pick<URLSearchParams, "getAll">,
  historyActive = false,
) {
  function link(
    href: string,
    label: string,
    icon: IconName,
    nested = true,
  ): Destination {
    return { href, label, icon, current: currentPath(path, href, nested) };
  }

  const query = Object.fromEntries(
    ["tab", "job", "blindReview"].map((key) => {
      const values = search.getAll(key);
      return [key, values.length > 1 ? values : values[0]];
    }),
  );
  const { view, job, filters } = getWorkspaceQuery(query);
  const blindReview =
    filters.blindReview === "true" || filters.blindReview === "false"
      ? filters.blindReview
      : undefined;

  const primary: Record<UserRole, Destination[]> = {
    candidate: [
      {
        ...link("/candidate/dashboard", "Dashboard", "dashboard"),
        ...(historyActive && { current: undefined }),
      },
      link("/candidate/onboarding", "Evaluation setup", "sliders"),
      {
        href: "/candidate/dashboard#score-progression",
        label: "Assessment history",
        current: historyActive ? "location" : undefined,
        icon: "clock",
      },
      link("/candidate/profile", "Profile", "user"),
    ],
    recruiter: tabs.map((tab) => ({
      href: workspaceUrl({
        tab,
        job: tab === "calibration" ? undefined : job,
        blindReview:
          tab === "discovery" || tab === "pipeline" ? blindReview : undefined,
      }),
      label: tabTitles[tab],
      icon: recruiterIcons[tab],
      current: path === workspacePath && view === tab ? "page" : undefined,
    })),
    admin: [
      link("/workspace", "Overview", "dashboard", false),
      link("/workspace/applications", "Recruiter applications", "briefcase"),
      link("/workspace/support", "Support tickets", "inbox"),
    ],
  };

  return [
    {
      label:
        role === "recruiter"
          ? "Hiring"
          : role === "admin"
            ? "Operations"
            : "Workspace",
      links: primary[role],
    },
    {
      label: "Account",
      links: [
        link("/notifications", "Notifications", "bell"),
        link("/settings", "Account settings", "sliders"),
        link("/contact/tickets", "My support tickets", "inbox"),
      ],
    },
    {
      label: "Resources",
      links: [
        link("/methodology", "Methodology", "file"),
        link("/contact", "Contact", "info", false),
        ...(role === "admin"
          ? [link("/become-a-recruiter", "Become a Recruiter", "external")]
          : []),
      ],
    },
  ];
}
