-- Optional schedule headings. Does not update or delete existing activities, moments, film links, or camera assignments.
-- CreateTable
CREATE TABLE "day_blueprint_sections" (
    "id" SERIAL NOT NULL,
    "day_blueprint_day_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "order_index" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "day_blueprint_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "package_schedule_sections" (
    "id" SERIAL NOT NULL,
    "package_event_day_id" INTEGER NOT NULL,
    "source_day_blueprint_section_id" INTEGER,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "order_index" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "package_schedule_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_schedule_sections" (
    "id" SERIAL NOT NULL,
    "project_event_day_id" INTEGER NOT NULL,
    "source_package_section_id" INTEGER,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "order_index" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_schedule_sections_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "day_blueprint_activities" ADD COLUMN "section_id" INTEGER;

-- AlterTable
ALTER TABLE "package_activities" ADD COLUMN "section_id" INTEGER;

-- AlterTable
ALTER TABLE "project_activities" ADD COLUMN "section_id" INTEGER;

-- CreateIndex
CREATE INDEX "day_blueprint_sections_day_blueprint_day_id_idx" ON "day_blueprint_sections"("day_blueprint_day_id");

-- CreateIndex
CREATE UNIQUE INDEX "day_blueprint_sections_day_blueprint_day_id_order_index_key" ON "day_blueprint_sections"("day_blueprint_day_id", "order_index");

-- CreateIndex
CREATE INDEX "package_schedule_sections_package_event_day_id_idx" ON "package_schedule_sections"("package_event_day_id");

-- CreateIndex
CREATE INDEX "package_schedule_sections_source_day_blueprint_section_id_idx" ON "package_schedule_sections"("source_day_blueprint_section_id");

-- CreateIndex
CREATE INDEX "project_schedule_sections_project_event_day_id_idx" ON "project_schedule_sections"("project_event_day_id");

-- CreateIndex
CREATE INDEX "project_schedule_sections_source_package_section_id_idx" ON "project_schedule_sections"("source_package_section_id");

-- CreateIndex
CREATE INDEX "day_blueprint_activities_section_id_idx" ON "day_blueprint_activities"("section_id");

-- CreateIndex
CREATE INDEX "package_activities_section_id_idx" ON "package_activities"("section_id");

-- CreateIndex
CREATE INDEX "project_activities_section_id_idx" ON "project_activities"("section_id");

-- AddForeignKey
ALTER TABLE "day_blueprint_sections" ADD CONSTRAINT "day_blueprint_sections_day_blueprint_day_id_fkey" FOREIGN KEY ("day_blueprint_day_id") REFERENCES "day_blueprint_days"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_schedule_sections" ADD CONSTRAINT "package_schedule_sections_package_event_day_id_fkey" FOREIGN KEY ("package_event_day_id") REFERENCES "package_event_days"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_schedule_sections" ADD CONSTRAINT "package_schedule_sections_source_day_blueprint_section_id_fkey" FOREIGN KEY ("source_day_blueprint_section_id") REFERENCES "day_blueprint_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_schedule_sections" ADD CONSTRAINT "project_schedule_sections_project_event_day_id_fkey" FOREIGN KEY ("project_event_day_id") REFERENCES "project_event_days"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_schedule_sections" ADD CONSTRAINT "project_schedule_sections_source_package_section_id_fkey" FOREIGN KEY ("source_package_section_id") REFERENCES "package_schedule_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "day_blueprint_activities" ADD CONSTRAINT "day_blueprint_activities_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "day_blueprint_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_activities" ADD CONSTRAINT "package_activities_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "package_schedule_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_activities" ADD CONSTRAINT "project_activities_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "project_schedule_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;
