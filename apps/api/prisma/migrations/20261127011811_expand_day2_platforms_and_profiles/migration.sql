/*
  Warnings:

  - You are about to drop the column `deploymentUrl` on the `CandidateProfile` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "ExperienceLevel" AS ENUM ('student', 'junior', 'mid', 'senior');

-- CreateEnum
CREATE TYPE "CollectionMethod" AS ENUM ('auto_fetched', 'manual_entry', 'hybrid');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Platform" ADD VALUE 'codewars';
ALTER TYPE "Platform" ADD VALUE 'atcoder';
ALTER TYPE "Platform" ADD VALUE 'gfg';
ALTER TYPE "Platform" ADD VALUE 'codechef';

-- AlterTable
ALTER TABLE "CandidateProfile" DROP COLUMN "deploymentUrl",
ADD COLUMN     "deploymentUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "experienceLevel" "ExperienceLevel",
ADD COLUMN     "portfolioUrl" TEXT;

-- AlterTable
ALTER TABLE "PlatformAccount" ADD COLUMN     "collectionMethod" "CollectionMethod" NOT NULL DEFAULT 'auto_fetched';
