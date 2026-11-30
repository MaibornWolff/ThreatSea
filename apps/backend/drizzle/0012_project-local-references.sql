ALTER TABLE "projects" ADD COLUMN "next_asset_number" integer DEFAULT 1 NOT NULL;
ALTER TABLE "projects" ADD COLUMN "next_generic_threat_number" integer DEFAULT 1 NOT NULL;
ALTER TABLE "projects" ADD COLUMN "next_measure_number" integer DEFAULT 1 NOT NULL;
ALTER TABLE "projects" ADD COLUMN "next_component_number" integer DEFAULT 1 NOT NULL;

ALTER TABLE "assets" ADD COLUMN "number" integer;
UPDATE "assets" SET "number" = numbered."number"
FROM (SELECT "id", ROW_NUMBER() OVER (PARTITION BY "projectId" ORDER BY "id") AS "number" FROM "assets") AS numbered
WHERE "assets"."id" = numbered."id";
ALTER TABLE "assets" ALTER COLUMN "number" SET NOT NULL;
ALTER TABLE "assets" ADD CONSTRAINT "assets_project_id_number_unique" UNIQUE("projectId","number");

ALTER TABLE "generic_threats" ADD COLUMN "number" integer;
ALTER TABLE "generic_threats" ADD COLUMN "next_threat_number" integer DEFAULT 1 NOT NULL;
UPDATE "generic_threats" SET "number" = numbered."number"
FROM (SELECT "id", ROW_NUMBER() OVER (PARTITION BY "projectId" ORDER BY "id") AS "number" FROM "generic_threats") AS numbered
WHERE "generic_threats"."id" = numbered."id";
ALTER TABLE "generic_threats" ALTER COLUMN "number" SET NOT NULL;
ALTER TABLE "generic_threats" ADD CONSTRAINT "generic_threats_project_id_number_unique" UNIQUE("projectId","number");

ALTER TABLE "threats" ADD COLUMN "number" integer;
UPDATE "threats" SET "number" = numbered."number"
FROM (SELECT "id", ROW_NUMBER() OVER (PARTITION BY "genericThreatId" ORDER BY "id") AS "number" FROM "threats") AS numbered
WHERE "threats"."id" = numbered."id";
ALTER TABLE "threats" ALTER COLUMN "number" SET NOT NULL;
ALTER TABLE "threats" ADD CONSTRAINT "threats_generic_threat_id_number_unique" UNIQUE("genericThreatId","number");

ALTER TABLE "measures" ADD COLUMN "number" integer;
UPDATE "measures" SET "number" = numbered."number"
FROM (SELECT "id", ROW_NUMBER() OVER (PARTITION BY "projectId" ORDER BY "id") AS "number" FROM "measures") AS numbered
WHERE "measures"."id" = numbered."id";
ALTER TABLE "measures" ALTER COLUMN "number" SET NOT NULL;
ALTER TABLE "measures" ADD CONSTRAINT "measures_project_id_number_unique" UNIQUE("projectId","number");

UPDATE "projects" SET "next_asset_number" = COALESCE((SELECT MAX("number") FROM "assets" WHERE "assets"."projectId" = "projects"."id"), 0) + 1;
UPDATE "generic_threats" SET "next_threat_number" = COALESCE((SELECT MAX("number") FROM "threats" WHERE "threats"."genericThreatId" = "generic_threats"."id"), 0) + 1;
UPDATE "projects" SET "next_generic_threat_number" = COALESCE((SELECT MAX("number") FROM "generic_threats" WHERE "generic_threats"."projectId" = "projects"."id"), 0) + 1;
UPDATE "projects" SET "next_measure_number" = COALESCE((SELECT MAX("number") FROM "measures" WHERE "measures"."projectId" = "projects"."id"), 0) + 1;

UPDATE "systems" SET "data" = jsonb_set(
    "data",
    '{components}',
    (SELECT jsonb_agg(
        CASE WHEN jsonb_typeof(component) = 'object' THEN component || jsonb_build_object('number', position) ELSE component END
        ORDER BY position)
     FROM jsonb_array_elements("data"->'components') WITH ORDINALITY AS numbered(component, position))
)
WHERE jsonb_typeof("data"->'components') = 'array' AND jsonb_array_length("data"->'components') > 0;

UPDATE "projects" SET "next_component_number" = COALESCE((
    SELECT jsonb_array_length("systems"."data"->'components')
    FROM "systems"
    WHERE "systems"."projectId" = "projects"."id" AND jsonb_typeof("systems"."data"->'components') = 'array'
), 0) + 1;
