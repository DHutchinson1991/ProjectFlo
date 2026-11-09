ALTER TABLE "project_films" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "project_films" ADD COLUMN IF NOT EXISTS "camera_count" INTEGER;
ALTER TABLE "project_film_scene_beats" ADD COLUMN IF NOT EXISTS "captured" BOOLEAN NOT NULL DEFAULT false;
