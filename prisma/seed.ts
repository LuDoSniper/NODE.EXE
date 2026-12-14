import "dotenv/config";
import bcrypt from "bcrypt";
import type { Prisma, Role } from "../generated/prisma/client.ts";
import { prisma } from "../src/db.ts";

if (process.env.NODE_ENV === "production") {
    throw new Error("Le seed de demonstration est interdit en production.");
}

const DEMO_PASSWORD = "DemoPass123!";

async function ensureDemoUser(email: string, role: Role, passwordHash: string) {
    return prisma.user.upsert({
        where: { email },
        update: { role, passwordHash, deletedAt: null },
        create: { email, role, passwordHash },
        select: { id: true, email: true, role: true },
    });
}

async function ensureDemoTicket(
    title: string,
    authorId: number,
    data: Prisma.TicketCreateInput,
) {
    const existing = await prisma.ticket.findFirst({
        where: { title, authorId },
        select: { id: true },
    });

    if (existing) return existing;
    return prisma.ticket.create({ data, select: { id: true } });
}

async function main() {
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

    const user = await ensureDemoUser("user@nodeexe.test", "USER", passwordHash);
    const tech = await ensureDemoUser("tech@nodeexe.test", "TECH", passwordHash);
    const admin = await ensureDemoUser("admin@nodeexe.test", "ADMIN", passwordHash);

    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();

    await ensureDemoTicket("Wi-Fi instable en salle Saint-Nectaire", user.id, {
        title: "Wi-Fi instable en salle Saint-Nectaire",
        description: "La connexion Wi-Fi se coupe environ toutes les dix minutes.",
        priority: "HIGH",
        status: "OPEN",
        createdAt: new Date(now - day),
        author: { connect: { id: user.id } },
        comments: {
            create: [{
                content: "J'ai deja redemarre mon ordinateur, sans amelioration.",
                author: { connect: { id: user.id } },
            }],
        },
    });

    await ensureDemoTicket("Imprimante du batiment B", user.id, {
        title: "Imprimante du batiment B",
        description: "L'imprimante ne prend plus les travaux d'impression en charge.",
        priority: "MEDIUM",
        status: "IN_PROGRESS",
        createdAt: new Date(now - 2 * day),
        author: { connect: { id: user.id } },
        assignedTech: { connect: { id: tech.id } },
        comments: {
            create: [
                {
                    content: "J'obtiens un message indiquant que l'imprimante est hors ligne.",
                    author: { connect: { id: user.id } },
                },
                {
                    content: "Je prends ce ticket en charge et verifie la connexion reseau.",
                    author: { connect: { id: tech.id } },
                },
            ],
        },
    });

    await ensureDemoTicket("Acces au compte Microsoft", user.id, {
        title: "Acces au compte Microsoft",
        description: "Impossible de se connecter au compte Microsoft de l'etablissement.",
        priority: "HIGH",
        status: "RESOLVED",
        createdAt: new Date(now - 4 * day),
        resolvedAt: new Date(now - 3 * day),
        author: { connect: { id: user.id } },
        assignedTech: { connect: { id: tech.id } },
        comments: {
            create: [{
                content: "Le probleme est resolu apres reinitialisation des informations de connexion.",
                author: { connect: { id: tech.id } },
            }],
        },
    });

    await ensureDemoTicket("Mise a jour du poste administratif", admin.id, {
        title: "Mise a jour du poste administratif",
        description: "Installation des mises a jour necessaires sur un poste administratif.",
        priority: "LOW",
        status: "CLOSED",
        createdAt: new Date(now - 7 * day),
        resolvedAt: new Date(now - 6 * day),
        author: { connect: { id: admin.id } },
        assignedTech: { connect: { id: tech.id } },
        comments: {
            create: [{
                content: "Mises a jour installees, ticket cloture.",
                author: { connect: { id: tech.id } },
            }],
        },
    });

    console.log("Seed NODE.EXE termine : 3 comptes de demo, 4 tickets et leurs commentaires.");
    console.log("Identifiants de demonstration (pour usage local uniquement) :");
    for (const account of [user, tech, admin]) {
        console.log(`  ${account.role}: ${account.email} / ${DEMO_PASSWORD}`);
    }
}

try {
    await main();
} catch (error) {
    console.error("Echec du seed :", error);
    process.exitCode = 1;
} finally {
    await prisma.$disconnect();
}
