
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import bcrypt from "bcrypt";
import request from "supertest";

import { app } from "../src/app.ts";
import { prisma } from "../src/db.ts";
import { signToken } from "../src/services/auth.service.ts";
import type { TicketPriority, TicketStatus } from "../generated/prisma/client.ts";

let authorId: number;
let otherUserId: number;
let authCookie: string;
let techCookie: string;
let adminCookie: string;

let otherTicketId: number;
let commentedTicketId: number;
let expectedSortIds: number[];

const validTicket = {
    title: "Problème de connexion",
    description: "Impossible de me connecter au réseau depuis ce matin.",
    priority: "HIGH",
};

type TicketResponse = {
    id: number;
    authorId: number;
    assignedTechId: number | null;
    priority: TicketPriority;
    status: TicketStatus;
    createdAt: string;
    _count: {
        comments: number;
    };
};

before(async () => {
    // Double garde fou pour être sûr de ne pas executer les tests sur la db de prod
    if (process.env.NODE_ENV !== "test" || !process.env.DATABASE_URL?.includes("test")) {
        throw new Error("Refus de lancer les tests hors de la base dediee.");
    }

    const passwordHash = await bcrypt.hash("TestPassword123!", 4);

    const author = await prisma.user.create({
        data: {
            email: "tickets.author@tests.nodeexe.test",
            passwordHash,
        },
    });

    const otherUser = await prisma.user.create({
        data: {
            email: "tickets.other@tests.nodeexe.test",
            passwordHash,
        },
    });

    const tech = await prisma.user.create({
        data: {
            email: "tickets.tech@tests.nodeexe.test",
            passwordHash,
            role: "TECH",
        },
    });

    const admin = await prisma.user.create({
        data: {
            email: "tickets.admin@tests.nodeexe.test",
            passwordHash,
            role: "ADMIN",
        },
    });

    authorId = author.id;
    otherUserId = otherUser.id;

    authCookie = `token=${signToken({ id: authorId })}`;
    techCookie = `token=${signToken({ id: tech.id })}`;
    adminCookie = `token=${signToken({ id: admin.id })}`;

    // Tickets avec des priorités, dates et assignations différentes pour tester le tri
    const createFixture = (
        title: string,
        priority: TicketPriority,
        createdAt: string,
        assignedTechId: number | null = null
    ) => {
        return prisma.ticket.create({
            data: {
                title,
                description: "Ticket de démonstration pour les tests.",
                authorId,
                priority,
                createdAt: new Date(createdAt),
                assignedTechId,
            },
        });
    };

    const highRecent = await createFixture(
        "HIGH récent",
        "HIGH",
        "2026-11-15T12:00:00.000Z"
    );

    const highOld = await createFixture(
        "HIGH ancien",
        "HIGH",
        "2026-11-10T12:00:00.000Z"
    );

    const medium = await createFixture(
        "MEDIUM non assigné",
        "MEDIUM",
        "2026-11-16T12:00:00.000Z"
    );

    const low = await createFixture(
        "LOW non assigné",
        "LOW",
        "2026-11-17T12:00:00.000Z"
    );

    const assignedHigh = await createFixture(
        "HIGH assigné",
        "HIGH",
        "2026-11-18T12:00:00.000Z",
        tech.id
    );

    expectedSortIds = [
        highRecent.id,
        highOld.id,
        medium.id,
        low.id,
        assignedHigh.id,
    ];

    commentedTicketId = highRecent.id;

    // Ticket appartenant à un autre utilisateur
    const otherTicket = await prisma.ticket.create({
        data: {
            title: "Ticket d'un autre utilisateur",
            description: "Ce ticket ne doit pas être visible par notre USER.",
            authorId: otherUserId,
            status: "RESOLVED",
            priority: "LOW",
        },
    });

    otherTicketId = otherTicket.id;

    // Commentaires pour vérifier le compteur
    await prisma.comment.createMany({
        data: [
            {
                content: "Premier commentaire",
                ticketId: commentedTicketId,
                authorId,
            },
            {
                content: "Deuxième commentaire",
                ticketId: commentedTicketId,
                authorId,
            },
        ],
    });
});

after(async () => {
    await prisma.$disconnect();
});

test("POST /api/tickets refuse un visiteur", async () => {
    await request(app)
        .post("/api/tickets")
        .send(validTicket)
        .expect(401);
});

test("POST /api/tickets crée un ticket", async () => {
    const response = await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send({
            title: "  Problème de connexion  ",
            description: validTicket.description,
        })
        .expect(201);

    assert.equal(response.body.title, "Problème de connexion");
    assert.equal(response.body.priority, "MEDIUM");
    assert.equal(response.body.authorId, authorId);

    const ticket = await prisma.ticket.findUniqueOrThrow({
        where: { id: response.body.id },
    });

    assert.equal(ticket.authorId, authorId);
    assert.equal(ticket.status, "OPEN");
    assert.equal(ticket.assignedTechId, null);
});

test("POST /api/tickets refuse les données invalides", async () => {
    await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send({
            title: "abc",
            description: validTicket.description,
        })
        .expect(400);

    await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send({
            title: "Titre valide",
            description: "court",
        })
        .expect(400);

    await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send({
            ...validTicket,
            priority: "URGENT",
        })
        .expect(400);
});

test("Un utilisateur ne peut pas usurper l'auteur d'un ticket", async () => {
    const response = await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send({
            ...validTicket,
            authorId: otherUserId,
            status: "RESOLVED",
            assignedTechId: otherUserId,
        })
        .expect(201);

    const ticket = await prisma.ticket.findUniqueOrThrow({
        where: { id: response.body.id },
    });

    assert.equal(ticket.authorId, authorId);
    assert.notEqual(ticket.authorId, otherUserId);
    assert.equal(ticket.status, "OPEN");
    assert.equal(ticket.assignedTechId, null);
});

test("GET /api/tickets refuse un visiteur", async () => {
    await request(app)
        .get("/api/tickets")
        .expect(401);
});

test("Un USER ne voit que ses propres tickets", async () => {
    const response = await request(app)
        .get("/api/tickets")
        .set("Cookie", authCookie)
        .expect(200);

    const tickets = response.body as TicketResponse[];

    assert.ok(tickets.length > 0);
    assert.ok(tickets.every((ticket) => ticket.authorId === authorId));
    assert.ok(!tickets.some((ticket) => ticket.id === otherTicketId));
});

test("Un TECH et un ADMIN peuvent consulter tous les tickets", async () => {
    for (const cookie of [techCookie, adminCookie]) {
        const response = await request(app)
            .get("/api/tickets")
            .set("Cookie", cookie)
            .expect(200);

        const tickets = response.body as TicketResponse[];

        assert.ok(tickets.some((ticket) => ticket.authorId === authorId));
        assert.ok(tickets.some((ticket) => ticket.id === otherTicketId));
    }
});

test("GET /api/tickets filtre les tickets par statut", async () => {
    const response = await request(app)
        .get("/api/tickets?status=OPEN")
        .set("Cookie", authCookie)
        .expect(200);

    const tickets = response.body as TicketResponse[];

    assert.ok(tickets.length > 0);
    assert.ok(tickets.every((ticket) => ticket.status === "OPEN"));
    assert.ok(tickets.every((ticket) => ticket.authorId === authorId));

    const resolvedResponse = await request(app)
        .get("/api/tickets?status=RESOLVED")
        .set("Cookie", techCookie)
        .expect(200);

    const resolvedTickets = resolvedResponse.body as TicketResponse[];

    assert.ok(resolvedTickets.some((ticket) => ticket.id === otherTicketId));
    assert.ok(resolvedTickets.every((ticket) => ticket.status === "RESOLVED"));
});

test("GET /api/tickets refuse un statut invalide", async () => {
    await request(app)
        .get("/api/tickets?status=INVALID")
        .set("Cookie", authCookie)
        .expect(400);

    await request(app)
        .get("/api/tickets?status=OPEN&status=CLOSED")
        .set("Cookie", authCookie)
        .expect(400);
});

test("Un TECH voit les tickets non assignés, puis par priorité, puis par date", async () => {
    const response = await request(app)
        .get("/api/tickets")
        .set("Cookie", techCookie)
        .expect(200);

    const tickets = response.body as TicketResponse[];

    const sortedFixtures = tickets
        .filter((ticket) => expectedSortIds.includes(ticket.id))
        .map((ticket) => ticket.id);

    assert.deepEqual(sortedFixtures, expectedSortIds);
});

test("Un USER voit ses tickets du plus récent au plus ancien", async () => {
    const response = await request(app)
        .get("/api/tickets")
        .set("Cookie", authCookie)
        .expect(200);

    const tickets = response.body as TicketResponse[];

    assert.ok(tickets.length > 1);

    for (let i = 1; i < tickets.length; i++) {
        const previous = tickets[i - 1];
        const current = tickets[i];

        assert.ok(previous);
        assert.ok(current);

        assert.ok(
            Date.parse(previous.createdAt) >= Date.parse(current.createdAt),
            "Les tickets doivent être classés par date décroissante"
        );
    }
});

test("GET /api/tickets inclut le nombre de commentaires", async () => {
    const response = await request(app)
        .get("/api/tickets")
        .set("Cookie", authCookie)
        .expect(200);

    const tickets = response.body as TicketResponse[];

    const ticket = tickets.find((ticket) => ticket.id === commentedTicketId);

    assert.ok(ticket, "Le ticket avec commentaires doit exister");
    assert.equal(ticket._count.comments, 2);
});
