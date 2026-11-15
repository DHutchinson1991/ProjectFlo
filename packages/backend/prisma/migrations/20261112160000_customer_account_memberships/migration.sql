-- Customer accounts: one account, many contacts, one primary.
-- Existing rows become Individual. Partner names and company fields are not read.
-- Rollback, only while each contact still heads at most one account:
--   UPDATE inquiries SET client_id = NULL;
--   DROP INDEX IF EXISTS client_contacts_one_primary_per_account;
--   DROP TABLE IF EXISTS client_contacts;
--   ALTER TABLE inquiries DROP CONSTRAINT IF EXISTS inquiries_client_id_fkey;
--   DROP INDEX IF EXISTS inquiries_client_id_idx;
--   ALTER TABLE inquiries DROP COLUMN IF EXISTS client_id;
--   ALTER TABLE clients DROP CONSTRAINT IF EXISTS clients_brand_id_fkey;
--   DROP INDEX IF EXISTS clients_brand_id_idx;
--   DROP INDEX IF EXISTS clients_contact_id_idx;
--   ALTER TABLE clients DROP COLUMN IF EXISTS brand_id;
--   ALTER TABLE clients DROP COLUMN IF EXISTS display_name;
--   ALTER TABLE clients DROP COLUMN IF EXISTS account_type;
--   DROP TYPE IF EXISTS customer_account_type;
--   CREATE UNIQUE INDEX clients_contact_id_key ON clients (contact_id);

CREATE TYPE "customer_account_type" AS ENUM ('Individual', 'Couple', 'Business');

ALTER TABLE "clients" ADD COLUMN "brand_id" INTEGER;
ALTER TABLE "clients" ADD COLUMN "display_name" TEXT;
ALTER TABLE "clients" ADD COLUMN "account_type" "customer_account_type" NOT NULL DEFAULT 'Individual';

ALTER TABLE "clients"
  ADD CONSTRAINT "clients_brand_id_fkey"
  FOREIGN KEY ("brand_id") REFERENCES "brands"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "clients_brand_id_idx" ON "clients"("brand_id");
CREATE INDEX "clients_contact_id_idx" ON "clients"("contact_id");

CREATE TABLE "client_contacts" (
  "id" SERIAL NOT NULL,
  "client_id" INTEGER NOT NULL,
  "contact_id" INTEGER NOT NULL,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  "account_role" TEXT NOT NULL DEFAULT 'member',
  "email_updates" BOOLEAN NOT NULL DEFAULT false,
  "sms_updates" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "client_contacts_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "client_contacts"
  ADD CONSTRAINT "client_contacts_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "client_contacts"
  ADD CONSTRAINT "client_contacts_contact_id_fkey"
  FOREIGN KEY ("contact_id") REFERENCES "contacts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "client_contacts_client_id_contact_id_key"
  ON "client_contacts"("client_id", "contact_id");
CREATE INDEX "client_contacts_contact_id_idx" ON "client_contacts"("contact_id");
CREATE INDEX "client_contacts_client_id_idx" ON "client_contacts"("client_id");
CREATE UNIQUE INDEX "client_contacts_one_primary_per_account"
  ON "client_contacts"("client_id") WHERE "is_primary" = true;

-- Backfill while clients.contact_id is still unique, so each inquiry joins one account.
UPDATE "clients" AS c
SET
  "brand_id" = ct."brand_id",
  "display_name" = NULLIF(BTRIM(CONCAT_WS(' ', ct."first_name", ct."last_name")), '')
FROM "contacts" AS ct
WHERE c."contact_id" = ct."id";

UPDATE "clients" SET "display_name" = 'Customer' WHERE "display_name" IS NULL;

INSERT INTO "client_contacts" (
  "client_id", "contact_id", "is_primary", "account_role", "email_updates", "sms_updates", "created_at"
)
SELECT "id", "contact_id", true, 'primary', true, false, CURRENT_TIMESTAMP
FROM "clients";

ALTER TABLE "inquiries" ADD COLUMN "client_id" INTEGER;

ALTER TABLE "inquiries"
  ADD CONSTRAINT "inquiries_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "inquiries_client_id_idx" ON "inquiries"("client_id");

UPDATE "inquiries" AS i
SET "client_id" = c."id"
FROM "clients" AS c
WHERE i."contact_id" = c."contact_id"
  AND i."client_id" IS NULL;

DROP INDEX "clients_contact_id_key";
