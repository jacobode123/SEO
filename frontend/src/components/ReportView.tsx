import React, { useMemo } from "react";
import type { SeoScanData, SeoCheckResult, CheckStatus } from "../types/seo";

type Props = {
  report: SeoScanData;
};

function scoreColor(score: number) {
  if (score >= 80) return "text-emerald-700 bg-emerald-50 ring-emerald-100";
  if (score >= 60) return "text-amber-700 bg-amber-50 ring-amber-100";
  return "text-rose-700 bg-rose-50 ring-rose-100";
}

function scoreLabel(score: number) {
  if (score >= 80) return "Excellent";
  if (score >= 60) return "Good";
  return "Poor";
}

function badgeClass(status: CheckStatus) {
  if (status === "pass") return "bg-emerald-50 text-emerald-700 ring-emerald-100";
  if (status === "warning") return "bg-amber-50 text-amber-700 ring-amber-100";
  return "bg-rose-50 text-rose-700 ring-rose-100";
}

function prettyKey(key: string): string {
  const map: Record<string, string> = {
    title: "Title",
    metaDescription: "Meta Description",
    viewport: "Viewport",
    canonical: "Canonical",
    robots: "Robots",
    charset: "Charset (UTF-8)",
    language: "HTML Language",
    ogTitle: "Open Graph: og:title",
    ogDescription: "Open Graph: og:description",
    ogImage: "Open Graph: og:image",
    ogUrl: "Open Graph: og:url",
    ogType: "Open Graph: og:type",
    twitterCard: "Twitter: twitter:card",
    twitterTitle: "Twitter: twitter:title",
    twitterDescription: "Twitter: twitter:description",
    twitterImage: "Twitter: twitter:image",
    h1: "H1 Presence",
    multipleH1: "Multiple H1",
    headingHierarchy: "Heading Hierarchy",
    https: "HTTPS",
    structuredData: "Structured Data (JSON-LD)",
    imageAlts: "Image Alt Attributes",
    pageLoadTime: "Page Load Time",
    pageSize: "Page Size",
  };

  return map[key] || key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
}

function orderKeys(keys: string[]): string[] {
  const priority = [
    "title",
    "metaDescription",
    "viewport",
    "canonical",
    "robots",
    "charset",
    "language",
    "ogTitle",
    "ogDescription",
    "ogImage",
    "ogUrl",
    "ogType",
    "twitterCard",
    "twitterTitle",
    "twitterDescription",
    "twitterImage",
    "h1",
    "multipleH1",
    "headingHierarchy",
    "https",
    "structuredData",
    "imageAlts",
    "pageLoadTime",
    "pageSize",
  ];
  const set = new Set(keys);
  const ordered = priority.filter((k) => set.has(k));
  const rest = keys.filter((k) => !priority.includes(k)).sort();
  return [...ordered, ...rest];
}

function CheckRow({ name, check }: { name: string; check: SeoCheckResult }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-slate-100 bg-white p-4 shadow-sm sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-sm font-semibold text-slate-900">{name}</h4>
          <span
            className={[
              "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1",
              badgeClass(check.status),
            ].join(" ")}
          >
            {check.status.toUpperCase()}
          </span>
        </div>
        <p className="mt-1 text-sm text-slate-600">{check.message}</p>
      </div>
      {check.value ? (
        <div className="shrink-0 rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 ring-1 ring-slate-100">
          {check.value}
        </div>
      ) : null}
    </div>
  );
}

export function ReportView({ report }: Props) {
  const keys = useMemo(() => orderKeys(Object.keys(report.checks)), [report.checks]);

  return (
    <section className="mt-6 space-y-4">
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Scanned URL</p>
            <p className="mt-1 truncate text-sm font-semibold text-slate-900">{report.url}</p>
            <p className="mt-1 text-xs text-slate-500">
              Scanned at <span className="font-medium text-slate-700">{new Date(report.scannedAt).toLocaleString()}</span>
            </p>
          </div>

          <div
            className={[
              "inline-flex items-center gap-3 rounded-2xl px-4 py-3 ring-1",
              scoreColor(report.score),
            ].join(" ")}
          >
            <div className="text-3xl font-bold tabular-nums">{report.score}</div>
            <div className="text-sm font-semibold">
              <div>Score</div>
              <div className="text-xs font-medium opacity-80">{scoreLabel(report.score)}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">SEO Checks</h3>
          <p className="text-xs text-slate-500">{keys.length} checks</p>
        </div>

        <div className="space-y-3">
          {keys.map((k) => (
            <CheckRow key={k} name={prettyKey(k)} check={report.checks[k]} />
          ))}
        </div>
      </div>
    </section>
  );
}
