-- One reading of the app server a minute, kept for 30 days, for the Control center's load history.
CREATE TABLE "ServerSample" (
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cpu" INTEGER NOT NULL,
    "memory" INTEGER NOT NULL,

    CONSTRAINT "ServerSample_pkey" PRIMARY KEY ("at")
);

-- Supabase serves the public schema over its own API; with row level security and no policy, nothing is served.
ALTER TABLE "ServerSample" ENABLE ROW LEVEL SECURITY;
