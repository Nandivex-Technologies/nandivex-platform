-- CreateTable
CREATE TABLE "_AreaHandlers" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_AreaHandlers_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_AreaHandlers_B_index" ON "_AreaHandlers"("B");

-- AddForeignKey
ALTER TABLE "_AreaHandlers" ADD CONSTRAINT "_AreaHandlers_A_fkey" FOREIGN KEY ("A") REFERENCES "IssueArea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AreaHandlers" ADD CONSTRAINT "_AreaHandlers_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
