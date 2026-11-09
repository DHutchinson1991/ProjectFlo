-- A wedding can sit on the calendar before a crew member is assigned.
ALTER TABLE "calendar_events" DROP CONSTRAINT "calendar_events_crew_id_fkey";
ALTER TABLE "calendar_events" ALTER COLUMN "crew_id" DROP NOT NULL;
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_crew_id_fkey" FOREIGN KEY ("crew_id") REFERENCES "crew"("id") ON DELETE SET NULL ON UPDATE CASCADE;
