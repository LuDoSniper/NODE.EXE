import { createServer } from "node:http";
import cookieParser from "cookie-parser";
import { app } from "./app.ts";
import { io } from "./realtime.ts";

const port = Number(process.env.PORT ?? 3000);
const server = createServer(app);

io.attach(server);
io.engine.use(cookieParser());

server.listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
