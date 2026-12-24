CREATE UNIQUE INDEX one_active_repair ON "Ticket"(tech) WHERE status IN ('assigned','on_site','proof_review');
ALTER TABLE "Ticket" ADD CONSTRAINT ticket_state CHECK(status IN ('review','retake','rejected','ready','assigned','on_site','proof_review','verified'));
ALTER TABLE "Member" ADD CONSTRAINT worker_role CHECK (role IN ('admin','citizen','tech') AND (NOT worker OR role='tech'));
ALTER TABLE "Member" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Ticket" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Alert" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Task" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Evidence" ENABLE ROW LEVEL SECURITY;
