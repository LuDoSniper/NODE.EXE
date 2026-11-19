import { createServer } from "node:http";
import { app } from "./app.ts";

const PORT = Number(process.env.PORT ?? 3000);

const httpServer = createServer(app);

httpServer.listen(PORT, () => console.log("Server started at http://localhost:3000"));
