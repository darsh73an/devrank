import type { PublicProfile } from "../../lib/professional-profile";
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
} from "./ProfileContent";

export function PublicProfileContent({
  profile,
  preview = false,
}: {
  profile: PublicProfile;
  preview?: boolean;
}) {
  const employment = profile.experience.filter(
    (record) => record.employmentType !== "internship",
  );
  const internships = profile.experience.filter(
    (record) => record.employmentType === "internship",
  );
  const heading = preview ? "h3" : "h2";
  const prefix = preview ? "preview-" : "";
  const links = profile.github || profile.linkedinUrl || profile.portfolioUrl;
  const hasSidebar = !!(profile.skills.length || links);
  const hasMain = !!(
    profile.bio ||
    profile.featuredProjects.length ||
    profile.education.length ||
    profile.experience.length
  );

  return (
    <div className="space-y-5 [overflow-wrap:anywhere]">
      <ProfileHeader profile={profile} heading={preview ? "h3" : "h1"} />
      {hasMain || hasSidebar ? (
        <div
          className={
            hasMain && hasSidebar
              ? "grid items-start gap-4 md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]"
              : "grid gap-4"
          }
        >
          {hasMain && (
            <div className="min-w-0 space-y-4">
              {profile.bio && (
                <ProfileSection
                  id={prefix + "about"}
                  title="About"
                  icon="user"
                  heading={heading}
                >
                  <ProfileText>{profile.bio}</ProfileText>
                </ProfileSection>
              )}
              {!!profile.featuredProjects.length && (
                <ProfileSection
                  id={prefix + "projects"}
                  title="Featured projects"
                  icon="code"
                  heading={heading}
                >
                  <p className="mb-3 text-sm text-foreground-muted">
                    Self-reported projects
                  </p>
                  <ul className="grid gap-3">
                    {profile.featuredProjects.map((project, index) => (
                      <li key={index} className={projectCard}>
                        <ProjectDetails
                          record={project}
                          heading={preview ? "h4" : "h3"}
                        />
                      </li>
                    ))}
                  </ul>
                </ProfileSection>
              )}
              {!!profile.education.length && (
                <ProfileSection
                  id={prefix + "education"}
                  title="Education"
                  icon="file"
                  heading={heading}
                >
                  <ul className={timeline}>
                    {profile.education.map((record, index) => (
                      <li key={index}>
                        <EducationDetails record={record} />
                      </li>
                    ))}
                  </ul>
                </ProfileSection>
              )}
              {[
                {
                  records: employment,
                  id: "employment",
                  title: "Employment experience",
                },
                {
                  records: internships,
                  id: "internships",
                  title: "Internships",
                },
              ].map(
                ({ records, id, title }) =>
                  records.length > 0 && (
                    <ProfileSection
                      key={id}
                      id={prefix + id}
                      title={title}
                      icon="briefcase"
                      heading={heading}
                    >
                      <ul className={timeline}>
                        {records.map((record, index) => (
                          <li key={index}>
                            <ExperienceDetails record={record} />
                          </li>
                        ))}
                      </ul>
                    </ProfileSection>
                  ),
              )}
            </div>
          )}
          {hasSidebar && (
            <div className="min-w-0 space-y-4">
              {!!profile.skills.length && (
                <ProfileSection
                  id={prefix + "skills"}
                  title="Technical skills"
                  icon="code"
                  heading={heading}
                >
                  <p className="mb-3 text-sm text-foreground-muted">
                    Self-reported skills
                  </p>
                  <ul className="flex flex-wrap gap-2">
                    {profile.skills.map(({ name }) => (
                      <li key={name}>
                        <SkillTag name={name} />
                      </li>
                    ))}
                  </ul>
                </ProfileSection>
              )}
              {links && (
                <ProfileSection
                  id={prefix + "links"}
                  title="Professional links"
                  icon="globe"
                  heading={heading}
                >
                  <ProfessionalLinks profile={profile} />
                </ProfileSection>
              )}
            </div>
          )}
        </div>
      ) : (
        <ProfileEmpty>Professional details have yet to be added.</ProfileEmpty>
      )}
    </div>
  );
}
