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
  app.get("/api/sbar/:patientId", (request, response) => {
    const state = runtime.state();
    const patient = state.patients.find((candidate) => candidate.id === request.params.patientId);
    if (!patient) throw new RuntimeHttpError(404, "Unknown patient.");
    const commitments = state.commitments.filter((item) => item.patientId === patient.id);
    response.json(languageService.draftSbarFor(patient, commitments));
  });
  app.post("/api/patients", (request, response) => {
    const body = request.body ?? {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const age = Number(body.age);
    const sex = body.sex === "female" || body.sex === "male" ? body.sex : undefined;
    const admitReason = typeof body.admitReason === "string" ? body.admitReason.trim() : "";
    if (!name || !admitReason || !sex || !Number.isFinite(age) || age <= 0 || age > 130) {
      throw new RuntimeHttpError(
        400,
        "Body must include name, age (1-130), sex (male|female), and admitReason.",
      );
    }
    const acuity = [1, 2, 3, 4, 5].includes(body.acuity) ? body.acuity : undefined;
    response.json(
      runtime.engine.admitPatient({
        name,
        age: Math.round(age),
        sex,
        admitReason,
        acuity,
        requiresDripCert: body.requiresDripCert === true,
        baselineVitals:
          body.baselineVitals && typeof body.baselineVitals === "object"
            ? body.baselineVitals
            : undefined,
      }),
    );
  });
  app.post("/api/patients/:id/vitals", (request, response) => {
    const state = runtime.state();
    const patient = state.patients.find((candidate) => candidate.id === request.params.id);
    if (!patient) throw new RuntimeHttpError(404, "Unknown patient.");
    const body = request.body ?? {};
    const numeric = (key: string, fallback: number, min: number, max: number): number => {
      const raw = body[key];
      if (raw === undefined || raw === null) return fallback;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < min || value > max) {
        throw new RuntimeHttpError(400, `Field ${key} must be a number between ${min} and ${max}.`);
      }
      return value;
    };
    const sample = {
      t: state.scenario.simTime,
      hr: numeric("hr", patient.currentVitals.hr, 10, 300),
      rr: numeric("rr", patient.currentVitals.rr, 2, 80),
      temp: numeric("temp", patient.currentVitals.temp, 30, 45),
      spo2: numeric("spo2", patient.currentVitals.spo2, 40, 100),
      sbp: numeric("sbp", patient.currentVitals.sbp, 40, 300),
      dbp: numeric("dbp", patient.currentVitals.dbp, 20, 200),
      supplementalO2:
        typeof body.supplementalO2 === "boolean"
          ? body.supplementalO2
          : patient.currentVitals.supplementalO2,
    };
    response.json(
      runtime.engine.ingest({
        simTime: state.scenario.simTime,
        vitals: [{ patientId: patient.id, sample }],
      }),
    );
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
