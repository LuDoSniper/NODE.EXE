import type {RequestHandler, ErrorRequestHandler} from "express";
import { HttpError } from "../HttpError.ts";

export const notFound: RequestHandler = (_, res) => {
    res.status(404).json({
        error: "Unknown route",
    });
};

export const errorHandler: ErrorRequestHandler = (err, _, res, next) => {
    if (res.headersSent) return next(err);

    if (err instanceof SyntaxError && "body" in err) {
        res.status(400).json({ error: "invalid JSON" });
        return;
    }

    if (err instanceof HttpError && err.status === 401) {
        res.status(401).json({ error: "Invalid credentials" })
        return;
    }

    console.error(err);

    res.status(500).json({
        error: "Internal server error",
    });
};
