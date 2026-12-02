export function StatCard({ label, value, hint, icon }) {
  return (
    <article className="v3-stat">
      <div className="v3-stat-top">
        <span className="v3-stat-label">{label}</span>
        {icon ? <span className="v3-stat-icon" aria-hidden="true">{icon}</span> : null}
      </div>
      <div className="v3-stat-value">{value}</div>
      {hint ? <div className="v3-stat-hint">{hint}</div> : null}
    </article>
  );
}

export function Gauge({ value, caption, sub }) {
  const pct = value == null || Number.isNaN(Number(value)) ? 0 : Math.max(0, Math.min(100, Number(value)));
  return (
    <div className="v3-gauge" style={{ '--p': pct }} role="img" aria-label={caption || `${pct}%`}>
      <div className="v3-gauge-arc" />
      <div className="v3-gauge-read">
        <strong>{caption || (value == null ? '—' : `${Math.round(pct)}%`)}</strong>
        {sub ? <span>{sub}</span> : null}
      </div>
    </div>
  );
}

export function RiskChip({ risk, children }) {
  return <span className={`v3-chip v3-risk-${risk || 'low'}`}>{children}</span>;
}

export function StatusChip({ status, children, onChange, options }) {
  if (!onChange) return <span className={`v3-chip v3-st-${status || 'none'}`}>{children}</span>;
  return (
    <select className={`v3-chip v3-st-${status || 'none'}`} value={status || 'absent'} onChange={(event) => onChange(event.target.value)} aria-label={children}>
      {(options || []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}

export function Meter({ value }) {
  const pct = value == null ? 0 : Math.max(0, Math.min(100, Number(value)));
  return <span className="v3-meter" style={{ '--p': `${pct}%` }}><span /></span>;
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="v3-tabline" role="tablist">
      {tabs.map((tab) => (
        <button key={tab.id} type="button" role="tab" aria-selected={value === tab.id} className={value === tab.id ? 'active' : undefined} onClick={() => onChange(tab.id)}>
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Avatar({ name }) {
  const letters = String(name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  return <span className="v3-avatar" aria-hidden="true">{letters || '?'}</span>;
}
