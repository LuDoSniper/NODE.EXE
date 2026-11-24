/*
  Warnings:

  - The required column `publicId` was added to the `Ticket` table with a prisma-level default value. This is not possible if the table is not empty. Please add this column as optional, then populate it before making it required.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Ticket" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "publicId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "authorId" INTEGER NOT NULL,
    "assignedTechId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "resolvedAt" DATETIME,
    CONSTRAINT "Ticket_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Ticket_assignedTechId_fkey" FOREIGN KEY ("assignedTechId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Ticket" (
    "id", "publicId", "title", "description", "priority", "status",
    "authorId", "assignedTechId", "createdAt", "updatedAt", "resolvedAt"
)
SELECT
    t."id",
    lower(
        substr(ts.timestamp_hex, 1, 8) || '-' ||
        substr(ts.timestamp_hex, 9, 4) || '-' ||
        '7' || substr(hex(randomblob(2)), 1, 3) || '-' ||
        substr('89ab', (random() & 3) + 1, 1) ||
        substr(hex(randomblob(2)), 1, 3) || '-' ||
        hex(randomblob(6))
    ),
    t."title", t."description", t."priority", t."status",
    t."authorId", t."assignedTechId", t."createdAt", t."updatedAt", t."resolvedAt"
FROM "Ticket" AS t
CROSS JOIN (
    SELECT printf(
        '%012x',
        CAST(strftime('%s', 'now') AS INTEGER) * 1000 +
        CAST(substr(strftime('%f', 'now'), 4, 3) AS INTEGER)
    ) AS timestamp_hex
) AS ts;
DROP TABLE "Ticket";
ALTER TABLE "new_Ticket" RENAME TO "Ticket";
CREATE UNIQUE INDEX "Ticket_publicId_key" ON "Ticket"("publicId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
