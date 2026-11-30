"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Scissors } from "lucide-react";

type Props = {
  start: string;
  end: string;
  onChange: (range: { enabled: boolean; start: string; end: string }) => void;
  expandRequest?: number;
};

export default function TrimSelector({ start, end, onChange, expandRequest = 0 }: Props) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (expandRequest > 0) setExpanded(true);
  }, [expandRequest]);

  return (
    <div className={`trim-selector ${expanded ? "expanded" : ""}`}>
      <button className="trim-toggle" onClick={() => {
        const next = !expanded;
        setExpanded(next);
        onChange({ enabled: next, start: start || "00:00", end });
      }} aria-expanded={expanded}>
        <span className="trim-icon"><Scissors size={15} /></span>
        <span><strong>Trim before saving</strong><small>Keep just the part you love</small></span>
        <ChevronDown size={17} className="trim-chevron" />
      </button>
      {expanded && (
        <div className="trim-body">
          <div className="trim-times">
            <label>START TIME<input value={start} onChange={(event) => onChange({ enabled: true, start: event.target.value, end })} aria-label="Start time" /></label>
            <span className="trim-dash">—</span>
            <label>END TIME<input value={end} onChange={(event) => onChange({ enabled: true, start, end: event.target.value })} aria-label="End time" /></label>
          </div>
          <input className="trim-range" type="range" min="0" max="42" defaultValue="42" aria-label="Clip duration" />
          <div className="range-labels"><span>00:00</span><span>00:42</span></div>
        </div>
      )}
    </div>
  );
}
