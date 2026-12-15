"use client";

import { useEffect, useRef } from "react";

import type { AnalysisResult, Patient } from "../lib/types";

export function UrgentModal({ patient, result, onOpen }: { patient: Patient; result: AnalysisResult; onOpen: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(20,35,55,0.34)] p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="cs-urgent-title"
        aria-describedby="cs-urgent-summary"
        className="cs-modal flex w-full max-w-[520px] flex-col max-h-[90dvh] overflow-y-auto rounded-2xl bg-white shadow-xl"
      >
        <div className="flex items-center gap-3 bg-red-soft px-6 py-5 text-red-ink">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3l10 18H2z" />
            <path d="M12 10v5M12 18v.5" />
          </svg>
          <div className="flex flex-col">
            <span className="text-[12.5px] font-semibold tracking-[0.06em] uppercase opacity-90">CancerSignal</span>
            <span id="cs-urgent-title" className="text-xl font-semibold">
              Urgent physician review
            </span>
          </div>
        </div>
        <div className="flex flex-col gap-3.5 px-5.5 py-5">
          <span className="text-[15px] font-semibold">
            {patient.name} · {patient.demo}
          </span>
          <span id="cs-urgent-summary" className="text-[15px] leading-normal text-ink-2">
            {result.summary}
          </span>
          <ul className="m-0 flex flex-col list-disc gap-1.5 pl-5 marker:text-red-main">
            {result.findings.map((f) => (
              <li key={f.id} className="text-sm font-medium text-ink">
                {f.title}
              </li>
            ))}
          </ul>
          <button
            ref={button}
            type="button"
            onClick={onOpen}
            className="min-h-11 cursor-pointer self-end rounded-lg bg-header px-5 py-2 text-sm font-semibold text-white"
          >
            Open findings
          </button>
        </div>
      </div>
    </div>
  );
}
