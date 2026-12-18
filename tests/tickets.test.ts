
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

let otherTicketPublicId: string;
let commentedTicketPublicId: string;
let expectedSortPublicIds: string[];

const uuidV7Regex = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const validTicket = {
    title: "Problème de connexion",
    description: "Impossible de me connecter au réseau depuis ce matin.",
    priority: "HIGH",
};

type TicketResponse = {
    publicId: string;
    title: string;
    description: string;
    priority: TicketPriority;
    status: TicketStatus;
    isAssigned: boolean;
    createdAt: string;
    updatedAt: string;
    resolvedAt: string | null;
};

type TicketListResponse = TicketResponse & {
    commentCount: number;
};

type TicketDetailResponse = TicketResponse & {
    comments: {
        content: string;
        createdAt: string;
        author: {
            email: string;
            role: "USER" | "TECH" | "ADMIN";
        };
    }[];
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

    expectedSortPublicIds = [
        highRecent.publicId,
        highOld.publicId,
        medium.publicId,
        low.publicId,
        assignedHigh.publicId,
    ];

    commentedTicketPublicId = highRecent.publicId;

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

    otherTicketPublicId = otherTicket.publicId;

    // Commentaires insérés dans le désordre pour tester le classement chronologique
    await prisma.comment.createMany({
        data: [
            {
                content: "Deuxième commentaire",
                ticketId: highRecent.id,
                authorId: tech.id,
                createdAt: new Date("2026-11-15T12:10:00.000Z"),
            },
            {
                content: "Premier commentaire",
                ticketId: highRecent.id,
                authorId,
                createdAt: new Date("2026-11-15T12:05:00.000Z"),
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

test("POST /api/tickets crée un ticket avec un UUID public", async () => {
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
    assert.equal(response.body.status, "OPEN");
    assert.equal(response.body.isAssigned, false);

    assert.match(response.body.publicId, uuidV7Regex);

    assert.equal("id" in response.body, false);
    assert.equal("authorId" in response.body, false);
    assert.equal("assignedTechId" in response.body, false);

    const ticket = await prisma.ticket.findUniqueOrThrow({
        where: { publicId: response.body.publicId },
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

test("Un utilisateur ne peut pas usurper l'auteur ou l'identifiant public d'un ticket", async () => {
    const forgedPublicId = "019b0123-4567-7abc-8def-0123456789ab";

    const response = await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send({
            ...validTicket,
            publicId: forgedPublicId,
            authorId: otherUserId,
            status: "RESOLVED",
            assignedTechId: otherUserId,
        })
        .expect(201);

    assert.match(response.body.publicId, uuidV7Regex);
    assert.notEqual(response.body.publicId, forgedPublicId);

    const ticket = await prisma.ticket.findUniqueOrThrow({
        where: { publicId: response.body.publicId },
    });

    assert.equal(ticket.authorId, authorId);
    assert.notEqual(ticket.authorId, otherUserId);
    assert.equal(ticket.status, "OPEN");
    assert.equal(ticket.assignedTechId, null);
    assert.equal(ticket.publicId, response.body.publicId);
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

    const tickets = response.body as TicketListResponse[];

    const authorTickets = await prisma.ticket.findMany({
        where: { authorId },
        select: { publicId: true },
    });

    const expectedPublicIds = authorTickets.map((ticket) => ticket.publicId);
    const actualPublicIds = tickets.map((ticket) => ticket.publicId);

    assert.ok(tickets.length > 0);
    assert.equal(actualPublicIds.length, expectedPublicIds.length);

    assert.deepEqual(
        new Set(actualPublicIds),
        new Set(expectedPublicIds)
    );

    assert.ok(!actualPublicIds.includes(otherTicketPublicId));
});

test("Un TECH et un ADMIN peuvent consulter tous les tickets", async () => {
    for (const cookie of [techCookie, adminCookie]) {
        const response = await request(app)
            .get("/api/tickets")
            .set("Cookie", cookie)
            .expect(200);

        const tickets = response.body as TicketListResponse[];

        assert.ok(tickets.some((ticket) => ticket.publicId === commentedTicketPublicId));
        assert.ok(tickets.some((ticket) => ticket.publicId === otherTicketPublicId));
    }
});

test("GET /api/tickets filtre les tickets par statut", async () => {
    const response = await request(app)
        .get("/api/tickets?status=OPEN")
        .set("Cookie", authCookie)
        .expect(200);

    const tickets = response.body as TicketListResponse[];

    assert.ok(tickets.length > 0);
    assert.ok(tickets.every((ticket) => ticket.status === "OPEN"));

    const resolvedResponse = await request(app)
        .get("/api/tickets?status=RESOLVED")
        .set("Cookie", techCookie)
        .expect(200);

    const resolvedTickets = resolvedResponse.body as TicketListResponse[];

    assert.ok(resolvedTickets.some((ticket) => ticket.publicId === otherTicketPublicId));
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

    const tickets = response.body as TicketListResponse[];

    const sortedFixtures = tickets
        .filter((ticket) => expectedSortPublicIds.includes(ticket.publicId))
        .map((ticket) => ticket.publicId);

    assert.deepEqual(sortedFixtures, expectedSortPublicIds);
});

test("Un USER voit ses tickets du plus récent au plus ancien", async () => {
    const response = await request(app)
        .get("/api/tickets")
        .set("Cookie", authCookie)
        .expect(200);

    const tickets = response.body as TicketListResponse[];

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

test("GET /api/tickets expose uniquement les propriétés publiques", async () => {
    const response = await request(app)
        .get("/api/tickets")
        .set("Cookie", authCookie)
        .expect(200);

    const tickets = response.body as TicketListResponse[];

    assert.ok(tickets.length > 0);

    for (const ticket of tickets) {
        assert.match(ticket.publicId, uuidV7Regex);

        assert.equal("id" in ticket, false);
        assert.equal("authorId" in ticket, false);
        assert.equal("assignedTechId" in ticket, false);
        assert.equal("_count" in ticket, false);

        assert.equal(typeof ticket.isAssigned, "boolean");
        assert.equal(typeof ticket.commentCount, "number");
    }
});

test("GET /api/tickets inclut le nombre de commentaires", async () => {
    const response = await request(app)
        .get("/api/tickets")
        .set("Cookie", authCookie)
        .expect(200);

    const tickets = response.body as TicketListResponse[];

    const ticket = tickets.find((ticket) => ticket.publicId === commentedTicketPublicId);

    assert.ok(ticket, "Le ticket avec commentaires doit exister");
    assert.equal(ticket.commentCount, 2);
});

test("GET /api/tickets/:publicId refuse un visiteur", async () => {
    await request(app)
        .get(`/api/tickets/${commentedTicketPublicId}`)
        .expect(401);
});

test("GET /api/tickets/:publicId refuse les identifiants invalides", async () => {
    await request(app)
        .get("/api/tickets/123")
        .set("Cookie", authCookie)
        .expect(400);

    await request(app)
        .get("/api/tickets/not-an-uuid")
        .set("Cookie", authCookie)
        .expect(400);

    await request(app)
        .get("/api/tickets/f47ac10b-58cc-4372-a567-0e02b2c3d479")
        .set("Cookie", authCookie)
        .expect(400);
});

test("GET /api/tickets/:publicId retourne 404 pour un ticket inexistant", async () => {
    const missingPublicId = "019b0123-4567-7abc-8def-0123456789ab";

    const response = await request(app)
        .get(`/api/tickets/${missingPublicId}`)
        .set("Cookie", techCookie)
        .expect(404);

    assert.deepEqual(response.body, {
        message: "Ticket not found",
    });
});

test("Un USER peut consulter son propre ticket", async () => {
    const response = await request(app)
        .get(`/api/tickets/${commentedTicketPublicId}`)
        .set("Cookie", authCookie)
        .expect(200);

    const ticket = response.body as TicketDetailResponse;

    assert.equal(ticket.publicId, commentedTicketPublicId);
    assert.equal(ticket.title, "HIGH récent");
    assert.equal(ticket.priority, "HIGH");
    assert.equal(ticket.status, "OPEN");
    assert.equal(ticket.isAssigned, false);
    assert.match(ticket.publicId, uuidV7Regex);

    assert.ok(Array.isArray(ticket.comments));
    assert.equal(ticket.comments.length, 2);
});

test("Un USER ne peut pas consulter le ticket d'un autre utilisateur", async () => {
    const inaccessibleResponse = await request(app)
        .get(`/api/tickets/${otherTicketPublicId}`)
        .set("Cookie", authCookie)
        .expect(404);

    const missingResponse = await request(app)
        .get("/api/tickets/019b0123-4567-7abc-8def-0123456789ab")
        .set("Cookie", authCookie)
        .expect(404);

    assert.deepEqual(inaccessibleResponse.body, missingResponse.body);
});

test("Un TECH et un ADMIN peuvent consulter le ticket d'un autre utilisateur", async () => {
    for (const cookie of [techCookie, adminCookie]) {
        const response = await request(app)
            .get(`/api/tickets/${otherTicketPublicId}`)
            .set("Cookie", cookie)
            .expect(200);

        const ticket = response.body as TicketDetailResponse;

        assert.equal(ticket.publicId, otherTicketPublicId);
        assert.equal(ticket.status, "RESOLVED");
    }
});

test("GET /api/tickets/:publicId retourne les commentaires dans l'ordre chronologique", async () => {
    const response = await request(app)
        .get(`/api/tickets/${commentedTicketPublicId}`)
        .set("Cookie", authCookie)
        .expect(200);

    const ticket = response.body as TicketDetailResponse;

    assert.equal(ticket.comments.length, 2);

    assert.deepEqual(
        ticket.comments.map((comment) => comment.content),
        ["Premier commentaire", "Deuxième commentaire"]
    );

    assert.equal(
        ticket.comments[0]?.createdAt,
        "2026-11-15T12:05:00.000Z"
    );

    assert.equal(
        ticket.comments[1]?.createdAt,
        "2026-11-15T12:10:00.000Z"
    );

    assert.deepEqual(ticket.comments[0]?.author, {
        email: "tickets.author@tests.nodeexe.test",
        role: "USER",
    });

    assert.deepEqual(ticket.comments[1]?.author, {
        email: "tickets.tech@tests.nodeexe.test",
        role: "TECH",
    });
});

test("GET /api/tickets/:publicId n'expose aucune donnée interne ou sensible", async () => {
    const response = await request(app)
        .get(`/api/tickets/${commentedTicketPublicId}`)
        .set("Cookie", techCookie)
        .expect(200);

    const ticket = response.body as TicketDetailResponse;

    assert.equal("id" in ticket, false);
    assert.equal("authorId" in ticket, false);
    assert.equal("assignedTechId" in ticket, false);
    assert.equal("passwordHash" in ticket, false);
    assert.equal("_count" in ticket, false);

    for (const comment of ticket.comments) {
        assert.deepEqual(
            Object.keys(comment).sort(),
            ["author", "content", "createdAt"].sort()
        );

        assert.deepEqual(
            Object.keys(comment.author).sort(),
            ["email", "role"].sort()
        );

        assert.equal("id" in comment, false);
        assert.equal("ticketId" in comment, false);
        assert.equal("authorId" in comment, false);
        assert.equal("passwordHash" in comment.author, false);
    }
});

test("GET /api/tickets/:publicId retourne un tableau vide si le ticket n'a aucun commentaire", async () => {
    const response = await request(app)
        .get(`/api/tickets/${otherTicketPublicId}`)
        .set("Cookie", techCookie)
        .expect(200);

    const ticket = response.body as TicketDetailResponse;

    assert.deepEqual(ticket.comments, []);
});

const newPath = async () => {
    const response = await request(app)
        .post("/api/tickets")
        .set("Cookie", authCookie)
        .send(validTicket)
        .expect(201);

    assert.equal(response.headers.location, "/api/tickets/" + response.body.publicId);
    return response.headers.location as string;
};

const patch = (path: string, cookie: string, status: TicketStatus) =>
    request(app).patch(path).set("Cookie", cookie).send({ status });

test("PATCH contrôle les droits, la forme et les transitions", async () => {
    const path = await newPath();
    await request(app).patch(path).send({ assignToMe: true }).expect(401);
    await patch("/api/tickets/123", techCookie, "OPEN").expect(400);
    await patch("/api/tickets/" + otherTicketPublicId, authCookie, "OPEN").expect(404);
    await request(app).patch(path).set("Cookie", techCookie).send({ assignedTechId: 1 }).expect(400);
    await request(app).patch(path).set("Cookie", techCookie).send({ assignToMe: true, status: "IN_PROGRESS" }).expect(400);
    await patch(path, authCookie, "IN_PROGRESS").expect(403);
    await patch(path, techCookie, "RESOLVED").expect(409);
    await patch(path, adminCookie, "CLOSED").expect(409);
});

test("Prise en charge, résolution, réouverture puis fermeture", async () => {
    const path = await newPath();
    const response = await request(app)
        .patch(path)
        .set("Cookie", techCookie)
        .send({ assignToMe: true })
        .expect(200);

    assert.equal(response.body.status, "IN_PROGRESS");
    assert.equal(response.body.isAssigned, true);
    assert.equal("assignedTechId" in response.body, false);

    const resolved = await patch(path, techCookie, "RESOLVED").expect(200);
    assert.ok(resolved.body.resolvedAt);
    await patch(path, adminCookie, "OPEN").expect(403);
    const reopened = await patch(path, authCookie, "OPEN").expect(200);
    assert.equal(reopened.body.isAssigned, false);
    assert.equal(reopened.body.resolvedAt, null);

    await patch(path, adminCookie, "IN_PROGRESS").expect(200);
    await patch(path, adminCookie, "RESOLVED").expect(200);
    await patch(path, adminCookie, "CLOSED").expect(200);
    await patch(path, authCookie, "OPEN").expect(409);
    await patch(path, techCookie, "IN_PROGRESS").expect(409);
    await request(app).post(path + "/comments").set("Cookie", adminCookie)
        .send({ content: "Trop tard" }).expect(409);
});

test("Deux TECH en concurrence, puis reprise par un ADMIN", async () => {
    const path = await newPath();
    const other = await prisma.user.create({
        data: {
            email: "other.tech@tests.nodeexe.test",
            role: "TECH",
            passwordHash: await bcrypt.hash("TestPassword123!", 4),
        },
    });
    const results = await Promise.all([
        patch(path, techCookie, "IN_PROGRESS"),
        patch(path, "token=" + signToken(other), "IN_PROGRESS"),
    ]);

    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    await patch(path, adminCookie, "IN_PROGRESS").expect(200);
    const publicId = path.slice("/api/tickets/".length);
    const ticket = await prisma.ticket.findUniqueOrThrow({ where: { publicId } });
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: "tickets.admin@tests.nodeexe.test" } });
    assert.equal(ticket.assignedTechId, admin.id);
});

test("Commentaires validés, limités aux personnes autorisées et sans données internes", async () => {
    const path = (await newPath()) + "/comments";
    const post = (cookie: string, content: string) =>
        request(app).post(path).set("Cookie", cookie).send({ content });

    await request(app).post(path).send({ content: "Bonjour" }).expect(401);
    await post(authCookie, "  ").expect(400);
    await post("token=" + signToken({ id: otherUserId }), "Bonjour").expect(404);
    for (const cookie of [authCookie, techCookie, adminCookie]) {
        const response = await post(cookie, " Bonjour ").expect(201);
        assert.equal(response.body.content, "Bonjour");
        assert.deepEqual(Object.keys(response.body.author).sort(), ["email", "role"]);
    }
});

test("Administration, rôle et révocation du JWT après suppression logique", async () => {
    const email = "tickets.other@tests.nodeexe.test";
    const cookie = "token=" + signToken({ id: otherUserId });
    const manage = (who: string, action: string) =>
        request(app).post("/admin").set("Cookie", who).type("form").send({ email, action });

    await request(app).get("/admin").set("Cookie", techCookie).expect(403);
    const page = await request(app).get("/admin").set("Cookie", adminCookie).expect(200);
    assert.ok(page.text.includes(email));
    assert.doesNotMatch(page.text, /passwordHash|\$2b\$/);
    await manage(authCookie, "ADMIN").expect(403);
    await manage(adminCookie, "INVALID").expect(400);
    await manage(adminCookie, "TECH").expect(303);
    const path = await newPath();
    await patch(path, cookie, "IN_PROGRESS").expect(200);
    await manage(adminCookie, "DELETE").expect(303);
    await request(app).get("/api/tickets").set("Cookie", cookie).expect(401);
    const ticket = await prisma.ticket.findUniqueOrThrow({
        where: { publicId: path.slice("/api/tickets/".length) },
    });
    assert.equal(ticket.assignedTechId, null);
    await patch(path, techCookie, "IN_PROGRESS").expect(200);
});

test("Les vues EJS appliquent les mêmes droits que l'API", async () => {
    await request(app).get("/").expect(303).expect("Location", "/login");
    const list = await request(app).get("/").set("Cookie", authCookie).expect(200);
    assert.match(list.text, /Mes tickets/);
    assert.ok(!list.text.includes(otherTicketPublicId));
    await request(app).get("/tickets/" + otherTicketPublicId).set("Cookie", authCookie).expect(404);
    await request(app).get("/tickets/" + otherTicketPublicId).set("Cookie", techCookie).expect(200);
    await request(app).get("/API/TICKETS").expect(401).expect("Content-Type", /json/);
});

test("Une requête de modification provenant d'une autre origine est refusée", async () => {
    await request(app).post("/api/tickets")
        .set("Cookie", authCookie)
        .set("Origin", "https://example.invalid")
        .send(validTicket)
        .expect(403);
});
