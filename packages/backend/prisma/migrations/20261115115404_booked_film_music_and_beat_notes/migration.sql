-- AlterTable
ALTER TABLE "film_scene_beats" ADD COLUMN     "notes" TEXT;

-- AlterTable
ALTER TABLE "project_film_scene_beats" ADD COLUMN     "notes" TEXT;

-- CreateTable
CREATE TABLE "project_scene_music" (
    "id" SERIAL NOT NULL,
    "project_scene_id" INTEGER NOT NULL,
    "music_name" TEXT NOT NULL,
    "artist" TEXT,
    "duration" INTEGER,
    "music_type" "MusicType" NOT NULL DEFAULT 'MODERN',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_scene_music_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_moment_music" (
    "id" SERIAL NOT NULL,
    "project_moment_id" INTEGER NOT NULL,
    "music_name" TEXT NOT NULL,
    "artist" TEXT,
    "duration" INTEGER,
    "music_type" "MusicType" NOT NULL DEFAULT 'MODERN',
    "overrides_scene_music" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_moment_music_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_scene_music_project_scene_id_key" ON "project_scene_music"("project_scene_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_moment_music_project_moment_id_key" ON "project_moment_music"("project_moment_id");

-- AddForeignKey
ALTER TABLE "project_scene_music" ADD CONSTRAINT "project_scene_music_project_scene_id_fkey" FOREIGN KEY ("project_scene_id") REFERENCES "project_film_scenes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_moment_music" ADD CONSTRAINT "project_moment_music_project_moment_id_fkey" FOREIGN KEY ("project_moment_id") REFERENCES "project_film_scene_moments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Copy catalogue music onto each booked scene and moment. Catalogue rows are not updated.
INSERT INTO "project_scene_music" ("project_scene_id", "music_name", "artist", "duration", "music_type", "updated_at")
SELECT scene."id", music."music_name", music."artist", music."duration", music."music_type", CURRENT_TIMESTAMP
FROM "project_film_scenes" scene
JOIN "scene_music" music ON music."film_scene_id" = scene."source_scene_id"
WHERE NOT EXISTS (
  SELECT 1 FROM "project_scene_music" existing WHERE existing."project_scene_id" = scene."id"
);

INSERT INTO "project_moment_music" ("project_moment_id", "music_name", "artist", "duration", "music_type", "overrides_scene_music", "updated_at")
SELECT moment."id", music."music_name", music."artist", music."duration", music."music_type", music."overrides_scene_music", CURRENT_TIMESTAMP
FROM "project_film_scene_moments" moment
JOIN "moment_music" music ON music."moment_id" = moment."source_moment_id"
WHERE NOT EXISTS (
  SELECT 1 FROM "project_moment_music" existing WHERE existing."project_moment_id" = moment."id"
);
