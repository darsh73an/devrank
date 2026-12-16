"use client";

import {
  PLATFORM_METADATA,
  PROFESSIONAL_PROFILE_LIMITS,
  ProfessionalLinkSchema,
  type Platform,
} from "@devrank/contracts";
import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import GuardedLink from "../../../../components/nav/GuardedLink";
import {
  EducationDetails,
  ExperienceDetails,
  ProfessionalLinks,
  ProfileEmpty,
  ProfileHeader,
  ProfileSection,
  ProfileText,
  ProjectDetails,
  SkillTag,
  projectCard,
  timeline,
} from "../../../../components/profile/ProfileContent";
import { Button } from "../../../../components/ui";
import { ConfirmAction } from "../../../../components/ui/ConfirmAction";
import { Icon, type IconName } from "../../../../components/ui/Icon";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import { Tooltip } from "../../../../components/ui/Tooltip";
import {
  type OwnerProfile,
  type RecordSection,
} from "../../../../lib/professional-profile";
import { useUnsavedChanges } from "../../../../lib/unsaved";
import { useOperation } from "../../../../lib/use-operation";
import {
  removeProfessionalRecord,
  saveProfessionalRecord,
  updateProfessionalDetails,
} from "./actions";
import {
  aboutFields,
  detailFields,
  educationFields,
  experienceFields,
  linkFields,
  projectFields,
  skillFields,
  validateAbout,
  validateDetails,
  validateEducation,
  validateExperience,
  validateLinks,
  validateProject,
  validateSkill,
} from "./fields";
import {
  ProfileForm,
  type Field,
  type ProfileDraft,
  type Validation,
} from "./ProfileForm";
import { ProfilePreview, Visibility } from "./Visibility";

type SectionId =
  | "profile-details"
  | "about"
  | "skills"
  | "education"
  | "employment"
  | "internships"
  | "projects"
  | "links";
type Editor = { section: SectionId; id?: string; field?: string };
const editorKey = ({ section, id }: Editor) => `${section}:${id ?? ""}`;
type Edit = (editor: Editor, trigger?: HTMLElement) => void;
type SectionKey = OwnerProfile["completeness"]["missingSections"][number];

const recommendations: Record<
  SectionKey,
  { label: string; id: SectionId; field?: string }
> = {
  headline: { label: "Headline", id: "profile-details", field: "headline" },
  bio: { label: "About", id: "about" },
  location: { label: "Location", id: "profile-details", field: "location" },
  skills: { label: "Technical skills", id: "skills" },
  background: { label: "Professional background", id: "education" },
  links: { label: "Professional links", id: "links" },
  availability: {
    label: "Availability",
    id: "profile-details",
    field: "availability",
  },
};

function Completeness({
  value,
  edit,
}: {
  value: OwnerProfile["completeness"];
  edit: Edit;
}) {
  const messages = new Map(
    value.recommendations.map(({ section, message }) => [section, message]),
  );
  return (
    <ProfileSection
      id="profile-completeness"
      title="Profile completeness"
      icon="chart"
      action={
        <Tooltip text="Completeness tracks profile sections independently of developer scores. Education or a project can fulfil the background section.">
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-accent">
            <Icon name="info" /> {value.percentage}%
          </span>
        </Tooltip>
      }
    >
      <progress
        className="block h-2 w-full overflow-hidden rounded-full accent-accent [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-surface-muted [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-accent [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-accent"
        value={value.percentage}
        max={100}
        aria-label="Profile completeness"
      />
      {value.missingSections.length ? (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {value.missingSections.map((section) => {
            const { label, id, field } = recommendations[section];
            return (
              <li key={section} className="text-sm">
                <a
                  href={`#${id}`}
                  className="inline-flex min-h-9 items-center gap-1 font-semibold text-accent hover:underline"
                  onClick={(event) => {
                    if (
                      event.button ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    )
                      return;
                    event.preventDefault();
                    if (field || id === "about" || id === "links") {
                      edit({ section: id, field }, event.currentTarget);
                    } else {
                      document.getElementById(id)?.focus();
                    }
                  }}
                >
                  {label}
                  <Icon name="chevron" className="size-3" />
                </a>
                <p className="text-xs leading-relaxed text-foreground-muted">
                  {messages.get(section)}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-foreground-muted">
          All recommended profile sections are complete.
        </p>
      )}
    </ProfileSection>
  );
}

type FormControls = {
  editor: Editor | undefined;
  edit: Edit;
  close: () => void;
  saving: boolean;
  onSaving: (value: boolean) => void;
  draftProps: (editor: Editor) => {
    draft?: ProfileDraft;
    onDraft: (draft?: ProfileDraft) => void;
  };
};

function RecordActions({
  section,
  id,
  name,
  edit,
  sectionId,
  saving,
  compact,
  onRemoved,
}: {
  section: RecordSection;
  id: string;
  name: string;
  edit: Edit;
  sectionId: SectionId;
  saving: boolean;
  compact: boolean;
  onRemoved: () => void;
}) {
  const operation = useOperation();
  return (
    <div className="flex flex-wrap gap-1">
      <Button
        size="sm"
        variant="ghost"
        className={compact ? "min-w-8! px-0!" : undefined}
        disabled={saving}
        aria-label={`Edit ${name}`}
        onClick={(event) =>
          edit({ section: sectionId, id }, event.currentTarget)
        }
      >
        {compact ? <Icon name="pencil" /> : "Edit"}
      </Button>
      <ConfirmAction
        size="sm"
        variant="ghost"
        className={compact ? "min-w-8! px-0!" : undefined}
        disabled={saving}
        aria-label={`Remove ${name}`}
        title={`Remove ${name}?`}
        consequence="This record will be removed from your candidate profile and any public profile using it."
        confirmLabel="Remove"
        run={() =>
          operation.execute(
            () => removeProfessionalRecord(section, id),
            () => {
              onRemoved();
              requestAnimationFrame(() =>
                document.getElementById(sectionId)?.focus(),
              );
              return "Profile record removed.";
            },
          )
        }
      >
        {compact ? <Icon name="trash" /> : "Remove"}
      </ConfirmAction>
    </div>
  );
}

function RecordList<T extends { id: string }>({
  controls,
  id,
  section,
  title,
  icon,
  singular,
  empty,
  description,
  records,
  name,
  fields,
  validate,
  render,
  layout = "timeline",
  count = records.length,
}: {
  controls: FormControls;
  id: SectionId;
  section: RecordSection;
  title: string;
  icon: IconName;
  singular: string;
  empty: string;
  description?: ReactNode;
  records: T[];
  name: (record: T) => string;
  fields: (record?: T) => Field[];
  validate: (form: FormData, record?: T) => Validation;
  render: (record: T) => ReactNode;
  layout?: "timeline" | "projects" | "skills";
  count?: number;
}) {
  const { editor, edit, close, saving, onSaving, draftProps } = controls;
  const active = editor?.section === id ? editor : undefined;
  const recordForm = (record?: T) => (
    <ProfileForm
      key={record?.id ?? id}
      {...draftProps({ section: id, id: record?.id })}
      label={record ? `Edit ${name(record)}` : `Add ${singular}`}
      fields={fields(record)}
      validate={(form) => validate(form, record)}
      save={(input) => saveProfessionalRecord(section, input, record?.id)}
      close={close}
      onSaving={onSaving}
    />
  );
  const limit =
    PROFESSIONAL_PROFILE_LIMITS[
      section === "featured-projects" ? "featuredProjects" : section
    ];

  return (
    <ProfileSection
      id={id}
      title={title}
      icon={icon}
      action={
        <Button
          size="sm"
          variant="secondary"
          disabled={saving || count >= limit}
          onClick={(event) => edit({ section: id }, event.currentTarget)}
        >
          <Icon name="plus" /> Add {singular}
        </Button>
      }
    >
      {description && (
        <p className="mb-3 text-sm text-foreground-muted">{description}</p>
      )}
      {count >= limit && (
        <p className="mb-3 text-xs text-foreground-muted">
          Limit reached ({limit} records).
        </p>
      )}
      {active && !active.id && (
        <div className={records.length ? "mb-3" : ""}>{recordForm()}</div>
      )}
      {!records.length && !active && <ProfileEmpty>{empty}</ProfileEmpty>}
      {!!records.length && (
        <ul
          className={
            layout === "skills"
              ? "flex flex-wrap gap-2"
              : layout === "projects"
                ? "grid gap-3 sm:grid-cols-2"
                : timeline
          }
        >
          {records.map((record) => (
            <li
              key={record.id}
              className={
                active?.id === record.id
                  ? "w-full sm:col-span-2"
                  : layout === "projects"
                    ? projectCard
                    : layout === "skills"
                      ? "inline-flex min-w-0 flex-wrap items-center gap-1 rounded-lg border border-line px-1"
                      : "flex flex-wrap items-start justify-between gap-2"
              }
            >
              {active?.id === record.id ? (
                recordForm(record)
              ) : (
                <>
                  <div
                    className={
                      layout === "timeline"
                        ? "min-w-0 flex-1 basis-48"
                        : layout === "skills"
                          ? "min-w-0 px-1"
                          : "min-w-0 flex-1"
                    }
                  >
                    {render(record)}
                  </div>
                  <RecordActions
                    {...{ section, saving, edit }}
                    id={record.id}
                    name={name(record)}
                    sectionId={id}
                    compact={layout === "skills"}
                    onRemoved={() =>
                      draftProps({ section: id, id: record.id }).onDraft()
                    }
                  />
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </ProfileSection>
  );
}

export function CandidateProfile({
  profile,
  targetRole,
  verifiedPlatforms,
}: {
  profile: OwnerProfile;
  targetRole: string;
  verifiedPlatforms: Platform[];
}) {
  const [editor, setEditor] = useState<Editor>();
  const [saving, setSaving] = useState(false);
  const trigger = useRef<HTMLElement | undefined>(undefined);
  const drafts = useRef(new Map<string, ProfileDraft>());
  useUnsavedChanges(() => drafts.current.size > 0);
  const draftProps: FormControls["draftProps"] = (item) => {
    const key = editorKey(item);
    return {
      draft: drafts.current.get(key),
      onDraft: (draft) => {
        if (draft) drafts.current.set(key, draft);
        else drafts.current.delete(key);
      },
    };
  };
  const edit: Edit = (next, source) => {
    if (saving) return;
    if (editor?.section === next.section && editor.id === next.id) {
      if (next.field) setEditor(next);
      return;
    }
    if (
      editor &&
      drafts.current.has(editorKey(editor)) &&
      !window.confirm(
        "Switch sections? Your draft will be kept until you save or cancel it.",
      )
    )
      return;
    trigger.current = source;
    setEditor(next);
  };
  function close() {
    if (editor) drafts.current.delete(editorKey(editor));
    setEditor(undefined);
    const source = trigger.current;
    const section = editor?.section;
    requestAnimationFrame(() => {
      if (source?.isConnected) source.focus();
      else
        (
          document.getElementById(section ?? "") ??
          document.getElementById("main-content")
        )?.focus();
    });
  }
  function detailForm(
    section: SectionId,
    label: string,
    fields: Field[],
    validate: (form: FormData) => Validation,
    footer?: ReactNode,
  ) {
    return (
      editor?.section === section && (
        <ProfileForm
          key={section}
          {...draftProps(editor)}
          fields={fields}
          label={label}
          validate={validate}
          save={updateProfessionalDetails}
          close={close}
          onSaving={setSaving}
          focusField={editor.field}
          footer={footer}
        />
      )
    );
  }
  function editButton(section: SectionId, label: string) {
    return (
      <Button
        size="sm"
        variant="secondary"
        disabled={saving}
        onClick={(event: MouseEvent<HTMLButtonElement>) =>
          edit({ section }, event.currentTarget)
        }
      >
        {label}
      </Button>
    );
  }

  const controls = {
    editor,
    edit,
    close,
    saving,
    onSaving: setSaving,
    draftProps,
  };
  const verified = [...new Set(verifiedPlatforms)].filter(
    (platform) => platform !== "github" || !profile.github?.isVerified,
  );
  const hasLinks =
    profile.github ||
    profile.linkedinUrl ||
    ProfessionalLinkSchema.safeParse(profile.portfolioUrl).success;
  const nextOrder = Math.min(
    999,
    profile.featuredProjects.reduce(
      (last, project) => Math.max(last, project.displayOrder),
      -1,
    ) + 1,
  );
  return (
    <div className="mx-auto max-w-6xl space-y-5 [overflow-wrap:anywhere]">
      <ProfileHeader
        profile={profile}
        imageUrl={profile.imageUrl}
        targetRole={targetRole}
        platformBadges={
          verified.length
            ? verified.map((platform) => (
                <StatusBadge
                  key={platform}
                  status="verified"
                  label={`${PLATFORM_METADATA[platform].displayName} verified`}
                />
              ))
            : undefined
        }
        actions={
          <>
            <Button
              disabled={saving}
              onClick={(event) =>
                edit({ section: "profile-details" }, event.currentTarget)
              }
            >
              <Icon name="sliders" /> Edit profile
            </Button>
            <ProfilePreview />
          </>
        }
      />
      {editor?.section === "profile-details" && (
        <ProfileSection
          id="profile-details"
          title="Edit profile details"
          icon="user"
        >
          {detailForm(
            "profile-details",
            "Edit profile details",
            detailFields(profile),
            (form) => validateDetails(form, profile),
            <GuardedLink
              href="/candidate/onboarding?step=profile"
              className="text-sm font-medium text-accent hover:underline"
            >
              Edit target role in evaluation setup
            </GuardedLink>,
          )}
        </ProfileSection>
      )}
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Completeness value={profile.completeness} edit={edit} />
        <Visibility visibility={profile.visibility} />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <ProfileSection
            id="about"
            title="About"
            icon="user"
            action={editButton("about", "Edit bio")}
          >
            {editor?.section === "about" ? (
              detailForm(
                "about",
                "Edit biography",
                aboutFields(profile),
                validateAbout,
              )
            ) : profile.bio ? (
              <ProfileText>{profile.bio}</ProfileText>
            ) : (
              <ProfileEmpty>
                Introduce yourself with your interests, strengths and the kind
                of work you want to do.
              </ProfileEmpty>
            )}
          </ProfileSection>
          <RecordList
            controls={controls}
            id="skills"
            section="skills"
            title="Technical skills"
            icon="code"
            singular="skill"
            layout="skills"
            description="Self-reported skills. Verified platform connections are shown in the profile header."
            empty="Add languages, frameworks or tools you can discuss."
            records={profile.skills}
            name={(record) => record.name}
            fields={skillFields}
            validate={(form, record) =>
              validateSkill(form, profile.skills, record?.id)
            }
            render={(record) => <SkillTag name={record.name} />}
          />
          <RecordList
            controls={controls}
            id="projects"
            section="featured-projects"
            title="Featured projects"
            icon="code"
            singular="project"
            layout="projects"
            description={
              <>
                Self-reported projects. Evaluated repositories appear on your{" "}
                <GuardedLink
                  href="/candidate/dashboard"
                  className="font-medium text-accent hover:underline"
                >
                  dashboard
                </GuardedLink>
                .
              </>
            }
            empty="Show what you built for a course, open-source contribution or personal project."
            records={profile.featuredProjects}
            name={(record) => record.name}
            fields={(record) => projectFields(record, nextOrder)}
            validate={validateProject}
            render={(record) => <ProjectDetails record={record} />}
          />
          <RecordList
            controls={controls}
            id="education"
            section="education"
            title="Education"
            icon="file"
            singular="education"
            empty="Add a degree, diploma or ongoing studies to show your background."
            records={profile.education}
            name={(record) => record.institution}
            fields={educationFields}
            validate={validateEducation}
            render={(record) => <EducationDetails record={record} />}
          />
          {(
            [
              {
                id: "employment",
                title: "Employment experience",
                singular: "role",
                empty:
                  "Early in your career? Education, internships and projects can show your experience.",
              },
              {
                id: "internships",
                title: "Internships",
                singular: "internship",
                empty:
                  "Add an internship if you have one. Education or a project also counts toward your profile background.",
              },
            ] as const
          ).map(({ id, title, singular, empty }) => (
            <RecordList
              key={id}
              controls={controls}
              id={id}
              section="experience"
              title={title}
              icon="briefcase"
              singular={singular}
              empty={empty}
              count={profile.experience.length}
              records={profile.experience.filter(
                (record) =>
                  (record.employmentType === "internship") ===
                  (id === "internships"),
              )}
              name={(record) => record.position}
              fields={(record) =>
                experienceFields(record, id === "internships")
              }
              validate={validateExperience}
              render={(record) => <ExperienceDetails record={record} />}
            />
          ))}
        </div>
        <aside aria-label="Profile tools" className="min-w-0 space-y-4">
          <ProfileSection
            id="links"
            title="Professional links"
            icon="globe"
            action={editButton("links", "Edit links")}
          >
            {editor?.section === "links" ? (
              detailForm(
                "links",
                "Edit professional links",
                linkFields(profile),
                (form) => validateLinks(form, profile),
              )
            ) : hasLinks ? (
              <ProfessionalLinks profile={profile} />
            ) : (
              <ProfileEmpty>
                Add your GitHub, LinkedIn or portfolio to help employers find
                your work.
              </ProfileEmpty>
            )}
            <GuardedLink
              href="/candidate/onboarding?step=platforms"
              className="mt-2 inline-flex rounded-sm text-sm font-medium text-accent hover:underline"
            >
              Manage linked GitHub account
            </GuardedLink>
          </ProfileSection>
        </aside>
      </div>
    </div>
  );
}
