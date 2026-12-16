import { ProfessionalLinkSchema } from "@devrank/contracts";
import type { ReactNode } from "react";
import { Badge } from "../ui/Badge";
import { Icon, type IconName } from "../ui/Icon";
import { StatusBadge } from "../ui/StatusBadge";
import {
  availabilityLabels,
  employmentLabels,
  type PublicProfile,
} from "../../lib/professional-profile";

const muted = "text-sm text-foreground-muted";
const dateFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function DateRange({
  start,
  end,
  current,
}: {
  start: string | null;
  end: string | null;
  current?: boolean;
}) {
  if (!start) return null;
  return (
    <p className={muted}>
      <time dateTime={start}>{dateFormat.format(new Date(start))}</time>
      {current
        ? " – Present"
        : end && (
            <>
              {" "}
              – <time dateTime={end}>{dateFormat.format(new Date(end))}</time>
            </>
          )}
    </p>
  );
}

export function ExternalProfileLink({
  url,
  icon,
  children,
}: {
  url: string | null;
  icon: IconName;
  children: ReactNode;
}) {
  const link = ProfessionalLinkSchema.safeParse(url);
  if (!link.success) return null;
  return (
    <a
      href={link.data}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      className="inline-flex min-h-8 items-center gap-1.5 rounded-sm text-sm font-medium text-accent hover:underline"
    >
      <Icon name={icon} className="shrink-0" /> {children}{" "}
      <Icon name="external" className="size-3 shrink-0" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function ProfileHeader({
  profile,
  imageUrl,
  targetRole,
  platformBadges,
  actions,
  heading = "h1",
}: {
  profile: Pick<
    PublicProfile,
    "name" | "headline" | "location" | "availability" | "openToWork" | "github"
  >;
  imageUrl?: string | null;
  targetRole?: string;
  platformBadges?: ReactNode;
  actions?: ReactNode;
  heading?: "h1" | "h3";
}) {
  const Heading = heading;
  const name = profile.name || "Developer profile";
  const initials = profile.name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("")
    .toUpperCase();
  return (
    <header className="ui-card bg-accent-subtle p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 basis-56 items-center gap-3 sm:gap-4">
          <div
            aria-hidden="true"
            className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-surface-muted text-xl font-semibold text-accent sm:size-20"
          >
            {initials || <Icon name="user" className="size-7" />}
            {imageUrl && (
              // The authenticated Clerk avatar is loaded directly with no referrer.
              <img
                src={imageUrl}
                alt=""
                width={80}
                height={80}
                referrerPolicy="no-referrer"
                className="absolute inset-0 size-full object-cover"
              />
            )}
          </div>
          <div className="min-w-0 flex-1 basis-auto">
            <Heading className="text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">
              {name}
            </Heading>
            {profile.headline && (
              <p className="mt-1 text-base text-foreground-muted">
                {profile.headline}
              </p>
            )}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {(targetRole || profile.location || profile.availability) && (
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-3 text-sm text-foreground-muted">
          {targetRole && (
            <li className="inline-flex items-center gap-1.5">
              <Icon name="briefcase" className="shrink-0" />{" "}
              <span>Target role · {targetRole}</span>
            </li>
          )}
          {profile.location && (
            <li className="inline-flex items-center gap-1.5">
              <Icon name="pin" className="shrink-0" />{" "}
              <span>{profile.location}</span>
            </li>
          )}
          {profile.availability && (
            <li className="inline-flex items-center gap-1.5">
              <Icon name="clock" className="shrink-0" />{" "}
              <span>{availabilityLabels[profile.availability]}</span>
            </li>
          )}
        </ul>
      )}
      {(profile.openToWork || profile.github?.isVerified || platformBadges) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {profile.openToWork && (
            <StatusBadge status="open" label="Open to work" />
          )}
          {profile.github?.isVerified && (
            <StatusBadge status="verified" label="GitHub verified" />
          )}
          {platformBadges}
        </div>
      )}
    </header>
  );
}

export function ProfileSection({
  id,
  title,
  icon,
  action,
  children,
  heading = "h2",
}: {
  id: string;
  title: string;
  icon: IconName;
  action?: ReactNode;
  children: ReactNode;
  heading?: "h2" | "h3";
}) {
  const Heading = heading;
  return (
    <section
      id={id}
      tabIndex={-1}
      aria-labelledby={id + "-heading"}
      className="ui-card min-w-0 scroll-mt-24 p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Heading
          id={id + "-heading"}
          className="flex items-center gap-2 text-base font-semibold tracking-tight"
        >
          <Icon name={icon} className="shrink-0 text-accent" /> {title}
        </Heading>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ProfileText({ children }: { children: string }) {
  return (
    <p className="text-sm leading-relaxed whitespace-pre-wrap">{children}</p>
  );
}

export function ProfileEmpty({ children }: { children: ReactNode }) {
  return <p className={muted}>{children}</p>;
}

export function SkillTag({ name }: { name: string }) {
  return <Badge className="px-2 py-1">{name}</Badge>;
}

export function EducationDetails({
  record,
}: {
  record: PublicProfile["education"][number];
}) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="font-semibold">{record.institution}</p>
      <p className={muted}>
        {record.degree} · {record.fieldOfStudy}
      </p>
      <DateRange
        start={record.startDate}
        end={record.endDate}
        current={record.currentlyStudying}
      />
      {record.description && <ProfileText>{record.description}</ProfileText>}
    </div>
  );
}

export function ExperienceDetails({
  record,
}: {
  record: PublicProfile["experience"][number];
}) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="font-semibold">{record.position}</p>
      <p className={muted}>
        {record.company} · {employmentLabels[record.employmentType]}
      </p>
      <DateRange
        start={record.startDate}
        end={record.endDate}
        current={record.currentlyWorking}
      />
      {record.description && <ProfileText>{record.description}</ProfileText>}
    </div>
  );
}

export function ProjectDetails({
  record,
  heading: Heading = "h3",
}: {
  heading?: "h3" | "h4";
  record: PublicProfile["featuredProjects"][number];
}) {
  return (
    <div className="min-w-0 flex-1 space-y-2">
      <Heading className="font-semibold">{record.name}</Heading>
      <DateRange start={record.startDate} end={record.endDate} />
      <ProfileText>{record.description}</ProfileText>
      {!!record.technologies.length && (
        <ul aria-label="Technologies" className="flex flex-wrap gap-1.5">
          {record.technologies.map((name) => (
            <li key={name}>
              <SkillTag name={name} />
            </li>
          ))}
        </ul>
      )}
      {(record.repositoryUrl || record.demoUrl) && (
        <div className="flex flex-wrap gap-x-4">
          <ExternalProfileLink url={record.repositoryUrl} icon="git">
            Repository
          </ExternalProfileLink>
          <ExternalProfileLink url={record.demoUrl} icon="external">
            Live demo
          </ExternalProfileLink>
        </div>
      )}
    </div>
  );
}

export function ProfessionalLinks({
  profile,
}: {
  profile: Pick<PublicProfile, "github" | "linkedinUrl" | "portfolioUrl">;
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {profile.github && (
        <li>
          <ExternalProfileLink url={profile.github.url} icon="git">
            GitHub · @{profile.github.handle}
          </ExternalProfileLink>
        </li>
      )}
      {profile.linkedinUrl && (
        <li>
          <ExternalProfileLink url={profile.linkedinUrl} icon="briefcase">
            LinkedIn
          </ExternalProfileLink>
        </li>
      )}
      {profile.portfolioUrl && (
        <li>
          <ExternalProfileLink url={profile.portfolioUrl} icon="globe">
            Portfolio
          </ExternalProfileLink>
        </li>
      )}
    </ul>
  );
}

export const projectCard =
  "flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface-muted/40 p-3";
export const timeline =
  "divide-y divide-line [&>li]:py-3 [&>li:first-child]:pt-0 [&>li:last-child]:pb-0";
