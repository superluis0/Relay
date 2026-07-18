import { useEffect, useState } from "react";

type RuntimeStatus = "checking" | "online" | "offline";

export default function App() {
  const [status, setStatus] = useState<RuntimeStatus>("checking");

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/health", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error("Runtime health check failed");
        }

        return response.json() as Promise<{ ok: boolean }>;
      })
      .then(({ ok }) => setStatus(ok ? "online" : "offline"))
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setStatus("offline");
        }
      });

    return () => controller.abort();
  }, []);

  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 px-6 text-slate-100">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center shadow-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">
          Relay — NIGHTINGALE runtime online
        </h1>
        <p className="mt-4 text-sm uppercase tracking-[0.2em] text-cyan-300">
          API status: {status}
        </p>
      </section>
    </main>
  );
}
