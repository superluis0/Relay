import { buildPreviewSnapshot } from "../dev/previewSnapshot";

export type DataSource = "live" | "preview";

/** Preview huddle plan for command responses / offline UI (same source as snapshot). */
export function previewHuddle() {
  return buildPreviewSnapshot().huddle;
}

async function readErrorMessage(response: Response, path: string): Promise<string> {
  const fallback = `${path} failed: ${response.status}`;
  try {
    const text = await response.text();
    if (!text) return fallback;
    try {
      const json = JSON.parse(text) as unknown;
      if (json && typeof json === "object") {
        const record = json as Record<string, unknown>;
        for (const key of ["error", "message", "detail"] as const) {
          const value = record[key];
          if (typeof value === "string" && value.trim()) return value;
        }
      }
      if (typeof json === "string" && json.trim()) return json;
    } catch {
      // plain-text body
    }
    if (text.trim().length > 0 && text.length < 300) return text.trim();
  } catch {
    // ignore body read failures
  }
  return fallback;
}

async function parseResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

async function get(path: string): Promise<unknown> {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, path));
  }
  return parseResponseBody(response);
}

async function post(path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(path, {
    method: "POST",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, path));
  }
  return parseResponseBody(response);
}

function previewNoop(name: string): void {
  console.warn(`[Glass Brain] command "${name}" is a no-op in preview mode`);
}

export type LlmStatus = { available: boolean; model: string };

export const commands = {
  async play(source: DataSource, body?: { speed?: number }): Promise<void> {
    if (source === "preview") {
      previewNoop("scenario/play");
      return;
    }
    await post("/api/scenario/play", body ?? undefined);
  },

  async pause(source: DataSource): Promise<void> {
    if (source === "preview") {
      previewNoop("scenario/pause");
      return;
    }
    await post("/api/scenario/pause");
  },

  async step(source: DataSource): Promise<void> {
    if (source === "preview") {
      previewNoop("scenario/step");
      return;
    }
    await post("/api/scenario/step");
  },

  async seek(source: DataSource, bookmark: string): Promise<void> {
    if (source === "preview") {
      previewNoop(`scenario/seek:${bookmark}`);
      return;
    }
    await post("/api/scenario/seek", { bookmark });
  },

  async reset(source: DataSource): Promise<void> {
    if (source === "preview") {
      previewNoop("scenario/reset");
      return;
    }
    await post("/api/scenario/reset");
  },

  async huddle(source: DataSource): Promise<unknown> {
    if (source === "preview") {
      // Resolve immediately with the preview plan so HuddleView has data without /api.
      return previewHuddle();
    }
    return post("/api/huddle");
  },

  async approve(source: DataSource, proposalId: string): Promise<void> {
    if (source === "preview") {
      previewNoop(`actions/${proposalId}/approve`);
      return;
    }
    await post(`/api/actions/${proposalId}/approve`, { actor: "charge-rn" });
  },

  async deny(source: DataSource, proposalId: string): Promise<void> {
    if (source === "preview") {
      previewNoop(`actions/${proposalId}/deny`);
      return;
    }
    await post(`/api/actions/${proposalId}/deny`, { actor: "charge-rn" });
  },

  async llmStatus(source: DataSource): Promise<LlmStatus> {
    if (source === "preview") {
      return { available: false, model: "" };
    }
    const result = await get("/api/llm/status");
    if (result && typeof result === "object") {
      const record = result as Record<string, unknown>;
      return {
        available: Boolean(record.available),
        model: typeof record.model === "string" ? record.model : "",
      };
    }
    return { available: false, model: "" };
  },

  async regenerateHuddleNarrative(source: DataSource): Promise<unknown> {
    if (source === "preview") {
      previewNoop("llm/huddle-narrative");
      return null;
    }
    return post("/api/llm/huddle-narrative");
  },

  async regenerateSbar(source: DataSource): Promise<unknown> {
    if (source === "preview") {
      previewNoop("llm/sbar");
      return null;
    }
    return post("/api/llm/sbar");
  },

  /** Live intake: admit a patient mid-run. */
  async admitPatient(
    source: DataSource,
    body: {
      name: string;
      age: number;
      sex: "male" | "female";
      admitReason: string;
      acuity?: number;
    },
  ): Promise<unknown> {
    if (source === "preview") {
      previewNoop("patients/admit");
      return null;
    }
    return post("/api/patients", body);
  },

  /** On-demand deterministic SBAR draft for any patient. */
  async fetchSbarFor(source: DataSource, patientId: string): Promise<unknown> {
    if (source === "preview") {
      previewNoop(`sbar/${patientId}`);
      return null;
    }
    return get(`/api/sbar/${patientId}`);
  },
};
