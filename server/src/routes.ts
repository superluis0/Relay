import express, { type ErrorRequestHandler } from "express";
import type { ChapterId } from "@relay/shared";

import { RuntimeHttpError } from "./engine/engine";
import { languageService } from "./llm/service";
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
  app.get("/api/llm/status", (_request, response) => response.json(languageService.status()));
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
  app.post("/api/llm/huddle-narrative", async (_request, response) => {
    const state = runtime.state();
    const plan = state.huddle ?? runtime.engine.buildHuddle()!;
    const narrative = await languageService.generateHuddleNarrativeLive(plan, state.patients);
    const huddle = { ...plan, ...narrative };
    runtime.engine.store.setHuddle(huddle);
    response.json(huddle);
  });
  app.post("/api/llm/sbar", async (_request, response) => {
    const state = runtime.state();
    if (!state.sbar) throw new RuntimeHttpError(409, "No SBAR is available to regenerate.");
    const heroId = languageService.heroPatientId();
    const hero = state.patients.find((patient) => patient.id === heroId);
    if (!hero) throw new RuntimeHttpError(409, "The hero patient is not available.");
    const commitments = state.commitments.filter((item) => item.patientId === hero.id);
    const sbar = await languageService.generateSbarLive(hero, commitments);
    runtime.engine.store.setSbar(sbar);
    response.json(sbar);
  });
  app.post("/api/llm/extract", async (_request, response) => {
    const state = runtime.state();
    const heroId = languageService.heroPatientId();
    const hero = state.patients.find((patient) => patient.id === heroId);
    if (!hero?.transcript) {
      throw new RuntimeHttpError(409, "The hero transcript is not available.");
    }
    const extraction = await languageService.extractCommitmentsLive(hero.transcript, hero.id);
    if (extraction.commitments.length === 0) {
      const current = state.commitments.filter((commitment) => commitment.patientId === hero.id);
      runtime.engine.store.addAudit({
        actor: "scenario-replay",
        action: "Live extraction produced no grounded commitments; the existing set was retained.",
      });
      response.json({ source: extraction.source, commitments: current });
      return;
    }
    const commitments = extraction.commitments.map((commitment) => ({
      ...commitment,
      patientId: hero.id,
      status: "active" as const,
    }));
    runtime.engine.store.replacePatientCommitments(hero.id, commitments);
    runtime.engine.store.addAudit({
      actor: "scenario-replay",
      action: `Re-extracted ${commitments.length} commitments from the hero transcript.`,
    });
    response.json({ source: extraction.source, commitments });
  });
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
