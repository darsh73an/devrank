BEGIN;

-- CreateEnum
CREATE TYPE "CandidateEmploymentType" AS ENUM ('full_time', 'part_time', 'contract', 'freelance', 'internship', 'apprenticeship', 'volunteer', 'other');

-- CreateEnum
CREATE TYPE "CandidateAvailability" AS ENUM ('immediate', 'within_one_month', 'within_three_months', 'flexible', 'unavailable');

-- AlterTable
ALTER TABLE "CandidateProfile" ADD COLUMN     "availability" "CandidateAvailability",
ADD COLUMN     "headline" VARCHAR(120),
ADD COLUMN     "linkedinUrl" VARCHAR(2048),
ADD COLUMN     "openToWork" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "publicProfileConsentAt" TIMESTAMP(3),
ADD COLUMN     "publicProfileId" UUID;

-- CreateTable
CREATE TABLE "CandidateSkill" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "normalizedName" VARCHAR(80) NOT NULL,

    CONSTRAINT "CandidateSkill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateEducation" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "institution" VARCHAR(160) NOT NULL,
    "degree" VARCHAR(120) NOT NULL,
    "fieldOfStudy" VARCHAR(120) NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "currentlyStudying" BOOLEAN NOT NULL DEFAULT false,
    "description" VARCHAR(1000),

    CONSTRAINT "CandidateEducation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateExperience" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "company" VARCHAR(160) NOT NULL,
    "position" VARCHAR(120) NOT NULL,
    "employmentType" "CandidateEmploymentType" NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "currentlyWorking" BOOLEAN NOT NULL DEFAULT false,
    "description" VARCHAR(1000),

    CONSTRAINT "CandidateExperience_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateFeaturedProject" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "technologies" VARCHAR(80)[] DEFAULT ARRAY[]::VARCHAR(80)[],
    "repositoryUrl" VARCHAR(2048),
    "demoUrl" VARCHAR(2048),
    "startDate" DATE,
    "endDate" DATE,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CandidateFeaturedProject_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CandidateSkill_candidateProfileId_normalizedName_key" ON "CandidateSkill"("candidateProfileId", "normalizedName");

-- CreateIndex
CREATE INDEX "CandidateEducation_candidateProfileId_startDate_id_idx" ON "CandidateEducation"("candidateProfileId", "startDate", "id");

-- CreateIndex
CREATE INDEX "CandidateExperience_candidateProfileId_startDate_id_idx" ON "CandidateExperience"("candidateProfileId", "startDate", "id");

-- CreateIndex
CREATE INDEX "CandidateFeaturedProject_candidateProfileId_displayOrder_id_idx" ON "CandidateFeaturedProject"("candidateProfileId", "displayOrder", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CandidateProfile_publicProfileId_key" ON "CandidateProfile"("publicProfileId");

-- AddForeignKey
ALTER TABLE "CandidateSkill" ADD CONSTRAINT "CandidateSkill_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateEducation" ADD CONSTRAINT "CandidateEducation_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateExperience" ADD CONSTRAINT "CandidateExperience_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateFeaturedProject" ADD CONSTRAINT "CandidateFeaturedProject_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A link and the candidate's explicit consent must exist together.
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_public_profile_consent_check"
    CHECK (("publicProfileId" IS NULL) = ("publicProfileConsentAt" IS NULL));

ALTER TABLE "CandidateEducation" ADD CONSTRAINT "CandidateEducation_date_range_check"
    CHECK ("endDate" IS NULL OR (NOT "currentlyStudying" AND "endDate" >= "startDate"));

ALTER TABLE "CandidateExperience" ADD CONSTRAINT "CandidateExperience_date_range_check"
    CHECK ("endDate" IS NULL OR (NOT "currentlyWorking" AND "endDate" >= "startDate"));

ALTER TABLE "CandidateFeaturedProject" ADD CONSTRAINT "CandidateFeaturedProject_date_order_check"
    CHECK ("endDate" IS NULL OR ("startDate" IS NOT NULL AND "endDate" >= "startDate")),
    ADD CONSTRAINT "CandidateFeaturedProject_displayOrder_check"
    CHECK ("displayOrder" BETWEEN 0 AND 999);

COMMIT;
