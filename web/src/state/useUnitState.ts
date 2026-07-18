import { useCallback, useEffect, useRef, useState } from "react";

import type { UnitStateSnapshot } from "@relay/shared";

import { buildMockSnapshot } from "../dev/mockSnapshot";
import type { DataSource } from "./commands";

const POLL_MS = 750;
const FAILURES_BEFORE_MOCK = 2;

export interface UnitStateHook {
  snapshot: UnitStateSnapshot | null;
  source: DataSource;
  error: string | null;
  refresh: () => void;
}

function preferMockEnv(): boolean {
  return import.meta.env.VITE_MOCK === "1";
}

export function useUnitState(): UnitStateHook {
  const forceMock = preferMockEnv();
  const [snapshot, setSnapshot] = useState<UnitStateSnapshot | null>(() =>
    forceMock ? buildMockSnapshot() : null,
  );
  const [source, setSource] = useState<DataSource>(forceMock ? "mock" : "live");
  const [error, setError] = useState<string | null>(null);
  const failuresRef = useRef(0);
  const sourceRef = useRef<DataSource>(forceMock ? "mock" : "live");
  const tickRef = useRef(0);

  const applyMock = useCallback(() => {
    sourceRef.current = "mock";
    setSource("mock");
    setSnapshot(buildMockSnapshot());
    setError(null);
  }, []);

  const fetchLive = useCallback(async (signal?: AbortSignal) => {
    if (preferMockEnv()) {
      applyMock();
      return;
    }
    if (sourceRef.current === "mock" && failuresRef.current >= FAILURES_BEFORE_MOCK) {
      // Stay on mock once we have fallen back after consecutive failures,
      // unless a manual refresh resets the failure counter.
      return;
    }

    try {
      const response = await fetch("/api/state", { signal });
      if (!response.ok) {
        throw new Error(`GET /api/state → ${response.status}`);
      }
      const data = (await response.json()) as UnitStateSnapshot;
      failuresRef.current = 0;
      sourceRef.current = "live";
      setSource("live");
      setSnapshot(data);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      failuresRef.current += 1;
      const message = err instanceof Error ? err.message : "fetch failed";
      setError(message);
      if (failuresRef.current >= FAILURES_BEFORE_MOCK) {
        applyMock();
      }
    }
  }, [applyMock]);

  const refresh = useCallback(() => {
    failuresRef.current = 0;
    if (preferMockEnv()) {
      applyMock();
      return;
    }
    sourceRef.current = "live";
    setSource("live");
    void fetchLive();
  }, [applyMock, fetchLive]);

  useEffect(() => {
    if (preferMockEnv()) {
      applyMock();
      return;
    }

    const controller = new AbortController();
    void fetchLive(controller.signal);

    const id = window.setInterval(() => {
      if (document.hidden) return;
      tickRef.current += 1;
      void fetchLive();
    }, POLL_MS);

    const onVisibility = () => {
      if (!document.hidden) void fetchLive();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      controller.abort();
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [applyMock, fetchLive]);

  return { snapshot, source, error, refresh };
}
