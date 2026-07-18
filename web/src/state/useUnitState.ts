import { useCallback, useEffect, useRef, useState } from "react";

import type { UnitStateSnapshot } from "@relay/shared";

import { buildPreviewSnapshot } from "../dev/previewSnapshot";
import type { DataSource } from "./commands";

const POLL_MS = 750;
const FAILURES_BEFORE_PREVIEW = 2;

export interface UnitStateHook {
  snapshot: UnitStateSnapshot | null;
  source: DataSource;
  error: string | null;
  refresh: () => void;
}

function preferPreviewEnv(): boolean {
  return import.meta.env.VITE_PREVIEW === "1";
}

export function useUnitState(): UnitStateHook {
  const forcePreview = preferPreviewEnv();
  const [snapshot, setSnapshot] = useState<UnitStateSnapshot | null>(() =>
    forcePreview ? buildPreviewSnapshot() : null,
  );
  const [source, setSource] = useState<DataSource>(forcePreview ? "preview" : "live");
  const [error, setError] = useState<string | null>(null);
  const failuresRef = useRef(0);
  const sourceRef = useRef<DataSource>(forcePreview ? "preview" : "live");
  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const applyPreview = useCallback(() => {
    sourceRef.current = "preview";
    setSource("preview");
    setSnapshot(buildPreviewSnapshot());
    setError(null);
  }, []);

  const fetchLive = useCallback(async () => {
    if (preferPreviewEnv()) {
      applyPreview();
      return;
    }
    if (sourceRef.current === "preview" && failuresRef.current >= FAILURES_BEFORE_PREVIEW) {
      // Stay on preview once we have fallen back after consecutive failures,
      // unless a manual refresh resets the failure counter.
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const requestId = ++requestSeqRef.current;

    try {
      const response = await fetch("/api/state", { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`GET /api/state → ${response.status}`);
      }
      const data = (await response.json()) as UnitStateSnapshot;
      if (requestId !== requestSeqRef.current) return;
      failuresRef.current = 0;
      sourceRef.current = "live";
      setSource("live");
      setSnapshot(data);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (requestId !== requestSeqRef.current) return;
      failuresRef.current += 1;
      const message = err instanceof Error ? err.message : "fetch failed";
      setError(message);
      if (failuresRef.current >= FAILURES_BEFORE_PREVIEW) {
        applyPreview();
      }
    }
  }, [applyPreview]);

  const refresh = useCallback(() => {
    failuresRef.current = 0;
    if (preferPreviewEnv()) {
      applyPreview();
      return;
    }
    sourceRef.current = "live";
    setSource("live");
    void fetchLive();
  }, [applyPreview, fetchLive]);

  useEffect(() => {
    if (preferPreviewEnv()) {
      applyPreview();
      return;
    }

    void fetchLive();

    const id = window.setInterval(() => {
      if (document.hidden) return;
      void fetchLive();
    }, POLL_MS);

    const onVisibility = () => {
      if (!document.hidden) void fetchLive();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      abortRef.current?.abort();
      // Invalidate any in-flight response that may still resolve after abort.
      requestSeqRef.current += 1;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [applyPreview, fetchLive]);

  return { snapshot, source, error, refresh };
}
