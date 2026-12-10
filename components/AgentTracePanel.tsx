"use client";

import type { AgentTrace } from "@/lib/types";

interface AgentTracePanelProps {
  title: string;
  description: string;
  traces: AgentTrace[];
  defaults: Array<{ title: string; detail: string }>;
}

/** Live multi-agent execution trace sidebar showing agent handoffs and timings. */
export function AgentTracePanel({
  title,
  description,
  traces,
  defaults,
}: AgentTracePanelProps) {
  return (
    <aside className="side" aria-label={title}>
      <h3>{title}</h3>
      <p>{description}</p>
      <div className="trace" aria-live="polite">
        {traces.length > 0
          ? traces.map((t, idx) => (
              <div className="ts on" key={t.id}>
                <i aria-hidden="true">{idx + 1}</i>
                <div>
                  <b>
                    {t.agent} · {t.step}{" "}
                    <span className="ms">{t.durationMs} ms</span>
                  </b>
                  <span>{t.detail}</span>
                </div>
              </div>
            ))
          : defaults.map((step, idx) => (
              <div className="ts" key={step.title}>
                <i aria-hidden="true">{idx + 1}</i>
                <div>
                  <b>
                    {step.title} <span className="ms">--</span>
                  </b>
                  <span>{step.detail}</span>
                </div>
              </div>
            ))}
      </div>
    </aside>
  );
}
