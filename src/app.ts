import express from "express";
import path from "node:path";
import cookieParser from "cookie-parser";
import morgan from "morgan";

import { router as siteRouter } from "./routes/site.routes.ts";
import { router as authRouter } from "./routes/auth.routes.ts";
import { router as ticketsRouter } from "./routes/tickets.route.ts";
import { errorHandler, notFound } from "./middlewares/errors.ts";
import { loadUser } from "./middlewares/auth.ts";
import { router as adminRouter } from "./routes/admin.routes.ts";

export const app = express();

app.locals.labels = {
    OPEN: "Ouvert",
    IN_PROGRESS: "En cours",
    RESOLVED: "Résolu",
    CLOSED: "Fermé",
};

app.locals.priorities = {
    LOW: "Basse",
    MEDIUM: "Normale",
    HIGH: "Haute",
};

app.set("view engine", "ejs");
app.set("views", path.join(process.cwd(), "views"));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

app.use(morgan(":method :status :response-time ms"));
app.use(express.static(path.join(process.cwd(), "public")));

app.use((req, res, next) => {
    const origin = req.headers.origin;
    const host = req.headers.host;

    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && origin &&
        origin !== "http://" + host && origin !== "https://" + host) {
        return res.status(403).json({ message: "Origine interdite" });
    }

    res.setHeader("Cache-Control", "no-store");
    next();
});

app.use(loadUser);

app.use("/admin", adminRouter);
app.use("/", siteRouter);
app.use("/", authRouter);
app.use("/api/tickets", ticketsRouter);

app.use(notFound);
app.use(errorHandler);
