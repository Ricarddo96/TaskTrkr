-- CreateTable
CREATE TABLE "UserLabel" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT,
    "color" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserLabel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardUserLabel" (
    "boardId" TEXT NOT NULL,
    "labelId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardUserLabel_pkey" PRIMARY KEY ("boardId","labelId")
);

-- CreateIndex
CREATE INDEX "UserLabel_userId_order_idx" ON "UserLabel"("userId", "order");

-- CreateIndex
CREATE INDEX "BoardUserLabel_labelId_idx" ON "BoardUserLabel"("labelId");

-- AddForeignKey
ALTER TABLE "UserLabel" ADD CONSTRAINT "UserLabel_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardUserLabel" ADD CONSTRAINT "BoardUserLabel_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardUserLabel" ADD CONSTRAINT "BoardUserLabel_labelId_fkey" FOREIGN KEY ("labelId") REFERENCES "UserLabel"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Nueva paleta (lib/labels.ts): cada color antiguo pasa a su equivalente. Las claves nuevas
-- no coinciden con ninguna antigua, así que volver a ejecutarlo no cambia nada.
UPDATE "Label" SET "color" = CASE "color"
    WHEN 'green'  THEN 'pine'
    WHEN 'lime'   THEN 'meadow'
    WHEN 'yellow' THEN 'sand'
    WHEN 'orange' THEN 'amber'
    WHEN 'red'    THEN 'terracotta'
    WHEN 'pink'   THEN 'alpenglow'
    WHEN 'purple' THEN 'heather'
    WHEN 'blue'   THEN 'lake'
    WHEN 'sky'    THEN 'glacier'
    WHEN 'black'  THEN 'stone'
    ELSE "color"
END
WHERE "color" IN ('green', 'lime', 'yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'sky', 'black');
