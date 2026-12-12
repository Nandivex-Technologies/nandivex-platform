-- Who was in a portal meeting, and when.
CREATE TABLE "MeetingVisit" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "sid" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL,
    "leftAt" TIMESTAMP(3),

    CONSTRAINT "MeetingVisit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MeetingVisit_sid_key" ON "MeetingVisit"("sid");
CREATE INDEX "MeetingVisit_meetingId_idx" ON "MeetingVisit"("meetingId");

ALTER TABLE "MeetingVisit" ADD CONSTRAINT "MeetingVisit_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;
