-- Separate confirmed event days from approximate timeframes.
-- Existing dated inquiries stay Exact. Their stored days are not rewritten.

CREATE TYPE "inquiry_date_state" AS ENUM ('Exact', 'Approximate', 'Unknown');

ALTER TABLE "inquiries" ADD COLUMN "date_state" "inquiry_date_state" NOT NULL DEFAULT 'Unknown';
ALTER TABLE "inquiries" ADD COLUMN "event_timeframe" TEXT;

UPDATE "inquiries" SET "date_state" = 'Exact' WHERE "wedding_date" IS NOT NULL;
