import type { DataSource } from "../lib/types";

type Props = {
  view: "nurse" | "doctor";
  onView: (v: "nurse" | "doctor") => void;
  useCS: boolean;
  onToggleCS: () => void;
  source: DataSource;
  onSource?: (s: DataSource) => void;
  onReset: () => void;
};

export function DemoBar({ view, onView, useCS, onToggleCS, source, onSource, onReset }: Props) {
  const prototype = source === "prototype";
  return (
    <header className="toolbar">
      <div className="wordmark">
        <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
          <rect width="36" height="36" rx="11" fill="currentColor" />
          <path d="M5 19h7l4-11 5 20 3-9h7" fill="none" stroke="white" strokeWidth="2.4" strokeLinejoin="round" />
        </svg>
        CancerSignal
      </div>
      <div className="roles" role="group" aria-label="Workspace">
        <button aria-label="Nurse view" aria-pressed={view === "nurse"} onClick={() => onView("nurse")}>Nurse</button>
        <button aria-label="Physician view" aria-pressed={view === "doctor"} onClick={() => onView("doctor")}>Physician</button>
      </div>
      <div className="tools">
        <div role="status" className="text-right text-xs text-mute">
          <strong>{prototype ? "Prototype · sample findings" : "Backend demo · saved records"}</strong>
          <div>Synthetic patients{prototype && " · session only"}</div>
        </div>
        <button popoverTarget="settings" aria-label="Demo settings" title="Demo settings" className="settings-button">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>
          </svg>
        </button>
      </div>
      <div id="settings" popover="auto" aria-label="Demo settings">
        <strong>Demo settings</strong>
        <button aria-pressed={useCS} onClick={onToggleCS}>
          {useCS ? "With CancerSignal" : "Current practice (no CancerSignal)"}
        </button>
        {onSource && <button onClick={() => onSource(prototype ? "backend" : "prototype")}>
          {prototype ? "Backend data" : "Prototype data"}
        </button>}
        <button onClick={onReset}>Reset demo</button>
        <p className="text-xs text-mute">Switching datasets resets the workspace. Saved backend notes are retained.</p>
      </div>
    </header>
  );
}
