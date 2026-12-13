-- Preserve the previous expiry of old portal meetings when switching to explicit ends.
-- Leave active visits, future rooms and rooms still within the old window alone.
UPDATE "Meeting" AS m
SET "endedAt" = m."startsAt" + (m."minutes" + 120) * INTERVAL '1 minute'
WHERE m."endedAt" IS NULL AND m."link" IS NULL AND m."status" = 'approved'
  AND m."startsAt" + (m."minutes" + 120) * INTERVAL '1 minute' < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
  AND NOT EXISTS (
    SELECT 1 FROM "MeetingVisit" AS v WHERE v."meetingId" = m."id" AND v."leftAt" IS NULL
  );
