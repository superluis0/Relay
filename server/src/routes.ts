import express, { type ErrorRequestHandler } from "express";
import type { ChapterId } from "@relay/shared";

import { RuntimeHttpError } from "./engine/engine";
import { createRuntime, type NightingaleRuntime } from "./runtime";

function actorFrom(body: unknown): string {
  if (!body || typeof body !== "object" || !("actor" in body) || typeof body.actor !== "string") {
    throw new RuntimeHttpError(400, "Body must include a non-empty actor string.");
  }
  if (!body.actor.trim()) throw new RuntimeHttpError(400, "Body must include a non-empty actor string.");
  return body.actor;
}

export function createApp(runtime: NightingaleRuntime = createRuntime()): express.Express {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_request, response) => {
    response.json({ ok: true, service: "nightingale-runtime" });
  });
  app.get("/api/state", (_request, response) => response.json(runtime.state()));
  app.post("/api/scenario/play", (request, response) => {
    const speed = request.body?.speed;
    response.json(runtime.play(speed));
  });
  app.post("/api/scenario/pause", (_request, response) => response.json(runtime.pause()));
  app.post("/api/scenario/step", (request, response) => {
    response.json(runtime.step(request.body?.minutes));
  });
  app.post("/api/scenario/seek", (request, response) => {
    const bookmark = request.body?.bookmark;
    if (typeof bookmark !== "string") {
      throw new RuntimeHttpError(400, "Body must include a bookmark string.");
    }
    response.json(runtime.seek(bookmark as ChapterId));
  });
  app.post("/api/scenario/reset", (_request, response) => response.json(runtime.reset()));
  app.post("/api/huddle", (_request, response) => response.json(runtime.engine.buildHuddle()));
  app.post("/api/actions/:id/approve", (request, response) => {
    response.json(runtime.engine.approve(request.params.id, actorFrom(request.body)));
  });
  app.post("/api/actions/:id/deny", (request, response) => {
    response.json(runtime.engine.deny(request.params.id, actorFrom(request.body)));
  });
  app.use((_request, response) => {
    response.status(404).json({ error: "Route not found." });
  });

  const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
    if (error instanceof RuntimeHttpError) {
      response.status(error.status).json({ error: error.message });
      return;
    }
    if (error instanceof SyntaxError) {
      response.status(400).json({ error: "Invalid JSON body." });
      return;
    }
    response.status(500).json({ error: error instanceof Error ? error.message : "Internal error." });
  };
  app.use(errorHandler);
  return app;
}
