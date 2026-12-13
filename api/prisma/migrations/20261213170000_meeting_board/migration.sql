-- CreateTable
CREATE TABLE "MeetingBoard" (
    "meetingId" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MeetingBoard_pkey" PRIMARY KEY ("meetingId","page")
);

-- AddForeignKey
ALTER TABLE "MeetingBoard" ADD CONSTRAINT "MeetingBoard_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;
