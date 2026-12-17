-- CreateTable
CREATE TABLE "ListLabel" (
    "listId" TEXT NOT NULL,
    "labelId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListLabel_pkey" PRIMARY KEY ("listId","labelId")
);

-- CreateIndex
CREATE INDEX "ListLabel_labelId_idx" ON "ListLabel"("labelId");

-- AddForeignKey
ALTER TABLE "ListLabel" ADD CONSTRAINT "ListLabel_listId_fkey" FOREIGN KEY ("listId") REFERENCES "List"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListLabel" ADD CONSTRAINT "ListLabel_labelId_fkey" FOREIGN KEY ("labelId") REFERENCES "Label"("id") ON DELETE CASCADE ON UPDATE CASCADE;

