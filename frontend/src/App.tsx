import React, { useMemo, useState } from "react";
import { Header } from "./components/Header";
import { ScanForm } from "./components/ScanForm";
import { ReportView } from "./components/ReportView";
import type { ApiResponse, SeoScanData } from "./types/seo";

function apiBase(): string {
  const v = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  return v && v.length > 0 ? v : "/api";
}

export default function App() {
  const [url, setUrl] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<SeoScanData | null>(null);

  const base = useMemo(() => apiBase(), []);

  async function scan() {
    setLoading(true);
    setError(null);
    setReport(null);

    try {
      const res = await fetch(`${base}/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });

      const data = (await res.json()) as ApiResponse;

      if (!res.ok || data.success === false) {
        const msg =
          data.success === false
            ? `${data.error.code}: ${data.error.message}`
            : `Request failed with status ${res.status}`;
        throw new Error(msg);
      }

      setReport(data.data);
    } catch (e: any) {
      setError(String(e?.message || "Unexpected error."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <Header />

        <div className="mt-6">
          <ScanForm url={url} onUrlChange={setUrl} onScan={scan} loading={loading} />
        </div>

        {error ? (
          <div className="mt-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-rose-200">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">Scan failed</p>
                <p className="mt-1 text-sm text-slate-700">{error}</p>
                <p className="mt-2 text-xs text-slate-500">
                  If you see <span className="font-medium">FORBIDDEN</span>, the website may block automated requests (403).
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {report ? <ReportView report={report} /> : null}

        <footer className="mt-10 text-center text-xs text-slate-500">
          <p>Built for Vercel serverless functions + Vite + React + Tailwind.</p>
        </footer>
      </div>
    </div>
  );
}
