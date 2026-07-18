import { buildMockSnapshot } from "../dev/mockSnapshot";

export type DataSource = "live" | "mock";

/** Mock huddle plan for command responses / offline UI (same source as snapshot). */
export function mockHuddle() {
  return buildMockSnapshot().huddle;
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

async function post(path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(path, {
    method: "POST",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, path));
  }
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function mockNoop(name: string): void {
  console.warn(`[Glass Brain] command "${name}" is a no-op in mock mode`);
}

export const commands = {
  async play(source: DataSource): Promise<void> {
    if (source === "mock") {
      mockNoop("scenario/play");
      return;
    }
    await post("/api/scenario/play");
  },

  async pause(source: DataSource): Promise<void> {
    if (source === "mock") {
      mockNoop("scenario/pause");
      return;
    }
    await post("/api/scenario/pause");
  },

  async step(source: DataSource): Promise<void> {
    if (source === "mock") {
      mockNoop("scenario/step");
      return;
    }
    await post("/api/scenario/step");
  },

  async seek(source: DataSource, bookmark: string): Promise<void> {
    if (source === "mock") {
      mockNoop(`scenario/seek:${bookmark}`);
      return;
    }
    await post("/api/scenario/seek", { bookmark });
  },

  async reset(source: DataSource): Promise<void> {
    if (source === "mock") {
      mockNoop("scenario/reset");
      return;
    }
    await post("/api/scenario/reset");
  },

  async huddle(source: DataSource): Promise<unknown> {
    if (source === "mock") {
      // Resolve immediately with the mock plan so HuddleView has data without /api.
      return mockHuddle();
    }
    return post("/api/huddle");
  },

  async approve(source: DataSource, proposalId: string): Promise<void> {
    if (source === "mock") {
      mockNoop(`actions/${proposalId}/approve`);
      return;
    }
    await post(`/api/actions/${proposalId}/approve`, { actor: "charge-rn" });
  },

  async deny(source: DataSource, proposalId: string): Promise<void> {
    if (source === "mock") {
      mockNoop(`actions/${proposalId}/deny`);
      return;
    }
    await post(`/api/actions/${proposalId}/deny`, { actor: "charge-rn" });
  },
};
