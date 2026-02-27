import express from "express";
import { identifyRouter } from "./routes/identify";
import { initDb } from "./db";

const app = express();

app.use(express.json());

app.get("/", (_req, res) => {
  res.json({
    message: "Bitespeed Identity Reconciliation Service",
    endpoints: {
      POST: "/identify",
    },
  });
});

app.use("/identify", identifyRouter);

export async function startServer(port = 3000) {
  await initDb();
  return app.listen(port, () => {
    console.log(`✅ Server running on http://localhost:${port}`);
  });
}

export { app };
