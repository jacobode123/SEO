import React, { useMemo, useState } from "react";

type Props = {
  url: string;
  onUrlChange: (value: string) => void;
  onScan: () => void;
  loading: boolean;
};

function Spinner() {
  return (
    <div
      className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white"
      aria-label="Loading"
    />
  );
}

export function ScanForm({ url, onUrlChange, onScan, loading }: Props) {
  const [touched, setTouched] = useState(false);

  const isValidLike = useMemo(() => {
    const v = url.trim();
    if (!v) return false;
    if (/^https?:\/\/.+/i.test(v)) return true;
    if (/^[a-z0-9.-]+\.[a-z]{2,}([/:?#].*)?$/i.test(v)) return true;
    return false;
  }, [url]);

  const showError = touched && !isValidLike;

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="text-sm font-medium text-slate-700">Website URL</label>
          <input
            value={url}
            onChange={(e) => onUrlChange(e.target.value)}
            onBlur={() => setTouched(true)}
            placeholder="https://example.com"
            className={[
              "mt-2 w-full rounded-xl border bg-white px-4 py-3 text-sm shadow-sm outline-none transition",
              showError
                ? "border-red-300 ring-2 ring-red-100"
                : "border-slate-200 focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100",
            ].join(" ")}
            disabled={loading}
            inputMode="url"
            autoComplete="url"
          />
          {showError ? (
            <p className="mt-2 text-xs text-red-600">
              Enter a valid URL (example.com or https://example.com).
            </p>
          ) : (
            <p className="mt-2 text-xs text-slate-500">
              Tip: You can paste a full URL or just a domain (we’ll assume https://).
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setTouched(true);
            if (isValidLike && !loading) onScan();
          }}
          disabled={loading || !isValidLike}
          className={[
            "inline-flex h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white shadow-sm transition",
            loading || !isValidLike
              ? "cursor-not-allowed bg-slate-300"
              : "bg-slate-900 hover:bg-slate-800 active:translate-y-[1px]",
          ].join(" ")}
        >
          {loading ? (
            <>
              <Spinner />
              <span>Scanning…</span>
            </>
          ) : (
            <span>Scan</span>
          )}
        </button>
      </div>
    </div>
  );
}
