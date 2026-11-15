-- Additive coverage and film-link columns. Does not delete rows or rewrite existing values.
-- CreateEnum
CREATE TYPE "CoverageMode" AS ENUM ('INHERIT', 'CUSTOM');

-- CreateEnum
CREATE TYPE "MomentLinkState" AS ENUM ('LINKED', 'UNLINKED', 'NEEDS_REVIEW');

-- CreateEnum
CREATE TYPE "CoverageOrigin" AS ENUM ('SAVED', 'INHERITED');

-- AlterTable
ALTER TABLE "film_scene_beats" ADD COLUMN     "link_state" "MomentLinkState" NOT NULL DEFAULT 'UNLINKED';

-- AlterTable
ALTER TABLE "film_scene_moments" ADD COLUMN     "link_state" "MomentLinkState" NOT NULL DEFAULT 'UNLINKED';

-- AlterTable
ALTER TABLE "moment_recording_setups" ADD COLUMN     "coverage_origin" "CoverageOrigin" NOT NULL DEFAULT 'SAVED';

-- AlterTable
ALTER TABLE "package_activities" ADD COLUMN     "coverage_slots" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "package_activity_moments" ADD COLUMN     "coverage_mode" "CoverageMode" NOT NULL DEFAULT 'INHERIT',
ADD COLUMN     "custom_coverage_slots" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "removed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "project_activities" ADD COLUMN     "coverage_slots" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "project_activity_moments" ADD COLUMN     "coverage_mode" "CoverageMode" NOT NULL DEFAULT 'INHERIT',
ADD COLUMN     "custom_coverage_slots" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "removed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "project_film_scene_beats" ADD COLUMN     "link_state" "MomentLinkState" NOT NULL DEFAULT 'UNLINKED',
ADD COLUMN     "project_activity_moment_id" INTEGER;

-- AlterTable
ALTER TABLE "project_film_scene_moments" ADD COLUMN     "link_state" "MomentLinkState" NOT NULL DEFAULT 'UNLINKED',
ADD COLUMN     "project_activity_moment_id" INTEGER;

-- AlterTable
ALTER TABLE "project_moment_recording_setups" ADD COLUMN     "coverage_origin" "CoverageOrigin" NOT NULL DEFAULT 'SAVED';

-- AlterTable
ALTER TABLE "scene_audio_sources" ADD COLUMN     "link_state" "MomentLinkState" NOT NULL DEFAULT 'UNLINKED';

-- CreateTable
CREATE TABLE "project_scene_audio_sources" (
    "id" SERIAL NOT NULL,
    "project_scene_id" INTEGER NOT NULL,
    "source_audio_source_id" INTEGER,
    "source_type" "AudioSourceType" NOT NULL,
    "project_activity_id" INTEGER,
    "project_activity_moment_id" INTEGER,
    "project_source_scene_id" INTEGER,
    "track_type" "AudioTrackType" NOT NULL DEFAULT 'SPEECH',
    "start_offset_seconds" INTEGER,
    "duration_seconds" INTEGER,
    "order_index" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "link_state" "MomentLinkState" NOT NULL DEFAULT 'UNLINKED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_scene_audio_sources_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_scene_audio_sources_project_scene_id_idx" ON "project_scene_audio_sources"("project_scene_id");

-- CreateIndex
CREATE INDEX "project_scene_audio_sources_project_activity_id_idx" ON "project_scene_audio_sources"("project_activity_id");

-- CreateIndex
CREATE INDEX "project_scene_audio_sources_project_activity_moment_id_idx" ON "project_scene_audio_sources"("project_activity_moment_id");

-- CreateIndex
CREATE INDEX "project_scene_audio_sources_project_source_scene_id_idx" ON "project_scene_audio_sources"("project_source_scene_id");

-- CreateIndex
CREATE INDEX "project_film_scene_beats_project_activity_moment_id_idx" ON "project_film_scene_beats"("project_activity_moment_id");

-- CreateIndex
CREATE INDEX "project_film_scene_moments_project_activity_moment_id_idx" ON "project_film_scene_moments"("project_activity_moment_id");

-- AddForeignKey
ALTER TABLE "project_scene_audio_sources" ADD CONSTRAINT "project_scene_audio_sources_project_scene_id_fkey" FOREIGN KEY ("project_scene_id") REFERENCES "project_film_scenes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scene_audio_sources" ADD CONSTRAINT "project_scene_audio_sources_project_activity_id_fkey" FOREIGN KEY ("project_activity_id") REFERENCES "project_activities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scene_audio_sources" ADD CONSTRAINT "project_scene_audio_sources_project_activity_moment_id_fkey" FOREIGN KEY ("project_activity_moment_id") REFERENCES "project_activity_moments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scene_audio_sources" ADD CONSTRAINT "project_scene_audio_sources_project_source_scene_id_fkey" FOREIGN KEY ("project_source_scene_id") REFERENCES "project_film_scenes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_film_scene_moments" ADD CONSTRAINT "project_film_scene_moments_project_activity_moment_id_fkey" FOREIGN KEY ("project_activity_moment_id") REFERENCES "project_activity_moments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_film_scene_beats" ADD CONSTRAINT "project_film_scene_beats_project_activity_moment_id_fkey" FOREIGN KEY ("project_activity_moment_id") REFERENCES "project_activity_moments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A pointer that is already stored stays Linked.
-- A moment pointer that is gone while the activity pointer remains is Needs Review, not Not Linked.
-- Rows with no source pointer stay Not Linked. Existing camera and audio rows are not updated.
UPDATE "film_scene_moments"
SET "link_state" = 'LINKED'
WHERE "package_activity_moment_id" IS NOT NULL;

UPDATE "film_scene_moments"
SET "link_state" = 'NEEDS_REVIEW'
WHERE "package_activity_moment_id" IS NULL
  AND "source_activity_id" IS NOT NULL;

UPDATE "film_scene_beats"
SET "link_state" = 'LINKED'
WHERE "source_moment_id" IS NOT NULL
   OR "source_activity_id" IS NOT NULL
   OR "source_scene_id" IS NOT NULL;

UPDATE "scene_audio_sources"
SET "link_state" = 'LINKED'
WHERE "source_moment_id" IS NOT NULL
   OR "source_activity_id" IS NOT NULL
   OR "source_scene_id" IS NOT NULL;

UPDATE "scene_audio_sources"
SET "link_state" = 'NEEDS_REVIEW'
WHERE "source_moment_id" IS NULL
  AND "source_activity_id" IS NULL
  AND "source_scene_id" IS NULL;

UPDATE "project_film_scene_moments"
SET "link_state" = 'LINKED'
WHERE "source_moment_id" IS NOT NULL;

UPDATE "project_film_scene_beats"
SET "link_state" = 'LINKED'
WHERE "source_beat_id" IS NOT NULL;
