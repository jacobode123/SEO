import React from "react";

export function Header() {
  return (
    <header className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 px-6 py-10 shadow-lg">
      <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
      <div className="absolute -left-20 -bottom-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
      <div className="relative">
        <h1 className="text-balance text-3xl font-semibold tracking-tight text-white sm:text-4xl">
          SEO Readiness Checker
        </h1>
        <p className="mt-2 max-w-2xl text-pretty text-sm text-white/90 sm:text-base">
          Scan any website URL and get a structured SEO report with a 0–100 readiness score.
        </p>
      </div>
    </header>
  );
}
