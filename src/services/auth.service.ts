import bcrypt from "bcrypt";
import { prisma } from "../db.ts";
import type { AuthInput } from "../schemas/auth.schema.ts";
import { HttpError } from "../HttpError.ts";
import jwt from "jsonwebtoken";

const DUMMY_PASSWORD_HASH = "$2b$12$uZPowA6yFek5U0JGpzgzrOxx3C8Pma0uZ58SdhYG7EP4/D3uZaiWK";
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) throw new Error("JWT_SECRET env var is not set !");

export const register = async (input: AuthInput) => {
    const passwordHash = await bcrypt.hash(input.password, 12);

    const user = await prisma.user.create({
        data: {
            email: input.email,
            passwordHash,
        },
        select: {
            id: true,
            email: true,
            role: true,
        },
    });

    return user;
};

export const login = async (input: AuthInput) => {
    const user = await prisma.user.findUnique({
        where: { email: input.email },
        select: {
            id: true,
            email: true,
            passwordHash: true,
            role: true,
            deletedAt: true,
        }
    });

    const isValid = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);

    if (!user || !isValid || user.deletedAt !== null) {
        throw new HttpError(401, "invalid credentials");
    }

    return {
        id: user.id,
        email: user.email,
        role: user.role,
    };
}

export const signToken = (user: { id: number }): string => {
    return jwt.sign(
        { id: user.id },
        JWT_SECRET,
        {
            algorithm: "HS256",
            expiresIn: "2h",
        }
    );
};

export const verifySession = (token: string) => {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });

    if (
        typeof payload === "string" ||
        typeof payload.id !== "number" ||
        !Number.isSafeInteger(payload.id) ||
        payload.id <= 0 ||
        typeof payload.exp !== "number"
    ) throw new Error("Invalid JWT");

    return { id: payload.id, exp: payload.exp };
};

export const verifyToken = (token: string) => verifySession(token).id;
