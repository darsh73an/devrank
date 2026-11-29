CREATE TYPE "CandidateOnboardingStep" AS ENUM (
    'role', 'profile', 'platforms', 'verification', 'resume', 'projects', 'consent', 'evaluation'
);

ALTER TABLE "CandidateProfile"
ADD COLUMN "onboardingStep" "CandidateOnboardingStep" NOT NULL DEFAULT 'role';
