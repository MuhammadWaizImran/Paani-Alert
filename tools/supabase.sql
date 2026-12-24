-- Optional, privileged, one-time setup after Prisma migrations in a dedicated Supabase project.
-- Run with no active producer and an empty task backlog before enabling PGMQ.
CREATE EXTENSION IF NOT EXISTS pgmq;
CREATE EXTENSION IF NOT EXISTS postgis;
SELECT pgmq.create('paani_jobs') WHERE NOT EXISTS (
 SELECT 1 FROM pgmq.list_queues() WHERE queue_name='paani_jobs'
);
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES ('paani-evidence','paani-evidence',false,4000000,ARRAY['image/webp'])
 ON CONFLICT (id) DO NOTHING;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM storage.buckets WHERE id='paani-evidence' AND public)
 THEN RAISE EXCEPTION 'A private bucket is required';
 END IF;
END $$;
-- The app never needs direct access to these tables through the public Data API.
REVOKE ALL ON "Ticket","Task","Alert","Member","Evidence","Event","Device","_prisma_migrations" FROM anon, authenticated;
