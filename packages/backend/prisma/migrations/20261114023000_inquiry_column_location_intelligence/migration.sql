-- Additive columns for Column 1 snapshots and Locations Library enrichment.
-- Existing rows keep their names, addresses, pins, and booking slots.
-- No updates. No deletes.

ALTER TABLE "locations_library" ADD COLUMN "website" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "sourced_description" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "description_attribution" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "photo_url" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "photo_author" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "photo_license" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "photo_source_url" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "photo_provenance" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "osm_type" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "osm_id" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "bbox_south" DOUBLE PRECISION;
ALTER TABLE "locations_library" ADD COLUMN "bbox_north" DOUBLE PRECISION;
ALTER TABLE "locations_library" ADD COLUMN "bbox_west" DOUBLE PRECISION;
ALTER TABLE "locations_library" ADD COLUMN "bbox_east" DOUBLE PRECISION;
ALTER TABLE "locations_library" ADD COLUMN "suggested_lat" DOUBLE PRECISION;
ALTER TABLE "locations_library" ADD COLUMN "suggested_lng" DOUBLE PRECISION;
ALTER TABLE "locations_library" ADD COLUMN "field_locks" JSONB;
ALTER TABLE "locations_library" ADD COLUMN "identity_status" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "identity_note" TEXT;
ALTER TABLE "locations_library" ADD COLUMN "research_suggestions" JSONB;
ALTER TABLE "locations_library" ADD COLUMN "researched_at" TIMESTAMP(3);

CREATE INDEX "locations_library_osm_type_osm_id_idx" ON "locations_library"("osm_type", "osm_id");

ALTER TABLE "inquiries" ADD COLUMN "customer_snapshot" TEXT;
ALTER TABLE "inquiries" ADD COLUMN "snapshot_mode" TEXT NOT NULL DEFAULT 'automatic';
ALTER TABLE "inquiries" ADD COLUMN "snapshot_fingerprint" TEXT;
ALTER TABLE "inquiries" ADD COLUMN "ceremony_location_id" INTEGER;
ALTER TABLE "inquiries" ADD COLUMN "reception_location_id" INTEGER;
ALTER TABLE "inquiries" ADD COLUMN "ceremony_customer_text" TEXT;
ALTER TABLE "inquiries" ADD COLUMN "reception_customer_text" TEXT;
ALTER TABLE "inquiries" ADD COLUMN "ceremony_research_key" TEXT;
ALTER TABLE "inquiries" ADD COLUMN "reception_research_key" TEXT;
ALTER TABLE "inquiries" ADD COLUMN "ceremony_candidates" JSONB;
ALTER TABLE "inquiries" ADD COLUMN "reception_candidates" JSONB;

CREATE INDEX "inquiries_ceremony_location_id_idx" ON "inquiries"("ceremony_location_id");
CREATE INDEX "inquiries_reception_location_id_idx" ON "inquiries"("reception_location_id");

ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_ceremony_location_id_fkey"
  FOREIGN KEY ("ceremony_location_id") REFERENCES "locations_library"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_reception_location_id_fkey"
  FOREIGN KEY ("reception_location_id") REFERENCES "locations_library"("id") ON DELETE SET NULL ON UPDATE CASCADE;
