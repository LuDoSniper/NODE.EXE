import express from "express";
import path from "node:path";
import cookieParser from "cookie-parser";
import morgan from "morgan";

import { router as siteRouter } from "./routes/site.routes.ts";
import { router as authRouter } from "./routes/auth.routes.ts";
import { router as ticketsRouter } from "./routes/tickets.route.ts";
import { errorHandler, notFound } from "./middlewares/errors.ts";
import { loadUser } from "./middlewares/auth.ts";
import { isProduction } from "./config/env.ts";

export const app = express();

app.set("view engine", "ejs");
app.set("views", path.join(process.cwd(), "views"));

app.use(express.json());
app.use(express.urlencoded());
app.use(cookieParser());

app.use(morgan(isProduction ? "combined" : "dev"));
app.use(express.static(path.join(process.cwd(), "public")));

app.use(loadUser);

app.use("/", siteRouter);
app.use("/", authRouter);
app.use("/api/tickets", ticketsRouter);

app.use(notFound);
app.use(errorHandler);
