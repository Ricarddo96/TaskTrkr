-- AlterTable
ALTER TABLE "Board" ADD COLUMN     "order" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Board_ownerId_order_idx" ON "Board"("ownerId", "order");


-- Backfill: conservar el orden actual (por fecha de creación) de los tableros de cada usuario
UPDATE "Board" AS b
SET "order" = ranked.rn
FROM (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "ownerId" ORDER BY "createdAt", "id") - 1 AS rn
  FROM "Board"
) AS ranked
WHERE b."id" = ranked."id";
