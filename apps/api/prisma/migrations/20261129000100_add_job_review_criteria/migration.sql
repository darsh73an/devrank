ALTER TABLE "JobPosting"
ADD COLUMN "acceptedReadiness" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "blindReview" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "RecruiterProfile" ADD COLUMN "blindReviewKey" UUID NOT NULL DEFAULT gen_random_uuid();
