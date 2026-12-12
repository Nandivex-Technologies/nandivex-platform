ALTER TABLE "Meeting" ADD COLUMN "endedAt" TIMESTAMP(3);

CREATE TABLE "MeetingRecording" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "egressId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'recording',
    "key" TEXT,
    "size" INTEGER NOT NULL DEFAULT 0,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MeetingRecording_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MeetingRecording_egressId_key" ON "MeetingRecording"("egressId");
CREATE INDEX "MeetingRecording_meetingId_idx" ON "MeetingRecording"("meetingId");

ALTER TABLE "MeetingRecording" ADD CONSTRAINT "MeetingRecording_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;
