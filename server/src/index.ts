import express from "express";

const app = express();
const port = 4601;

app.get("/api/health", (_request, response) => {
  response.json({ ok: true, service: "nightingale-runtime" });
});

app.listen(port, () => {
  console.log(`NIGHTINGALE runtime listening on port ${port}`);
});
