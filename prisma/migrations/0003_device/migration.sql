CREATE TABLE "Device" (
 "token" TEXT PRIMARY KEY,
 "owner" TEXT NOT NULL,
 "updated" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "Device_owner_idx" ON "Device"("owner");
ALTER TABLE "Device" ENABLE ROW LEVEL SECURITY;
