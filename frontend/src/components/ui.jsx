import { useLanguage } from '../context/LanguageContext';
import { errorText } from '../utils/format';

export function Alert({ type = 'error', children }) {
  if (!children) return null;
  return <div className={`alert alert-${type}`}>{children}</div>;
}

export function Stat({ label, value, hint }) {
  return (
    <div className="stat">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      {hint && <div className="muted small">{hint}</div>}
    </div>
  );
}

export function Loading() {
  const { t } = useLanguage();
  return (
    <div className="skeleton" role="status" aria-live="polite">
      <span className="sr-only">{t('common.loading')}</span>
      <span className="skeleton-line" />
      <span className="skeleton-line skeleton-line-mid" />
      <span className="skeleton-line skeleton-line-short" />
    </div>
  );
}

export function ScreenLoading() {
  const { t } = useLanguage();
  return (
    <div className="center">
      <div className="card splash-card" role="status" aria-live="polite">
        <img src="/assets/acu-crest.png" alt="" width="72" height="96" />
        <span className="spinner spinner-lg" aria-hidden="true" />
        <p className="muted m0">{t('common.loading')}</p>
        <div className="skeleton" aria-hidden="true">
          <span className="skeleton-line" />
          <span className="skeleton-line skeleton-line-short" />
        </div>
      </div>
    </div>
  );
}

export function LoadError({ error, onRetry }) {
  const { t } = useLanguage();
  return (
    <Alert>
      <div className="row between">
        <span>{errorText(error, t)}</span>
        {onRetry && <button type="button" className="b b-ghost" onClick={onRetry}>{t('common.retry')}</button>}
      </div>
    </Alert>
  );
}

export function FetchBody({ loading, error, data, onRetry, children }) {
  if (loading) return <Loading />;
  if (error || data == null) return <LoadError error={error} onRetry={onRetry} />;
  return typeof children === 'function' ? children(data) : children;
}

export function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Tag({ kind = 'muted', children }) {
  return <span className={`tag tag-${kind}`}>{children}</span>;
}

export function Meter({ value, label }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="meter" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="empty-state">
      <p className="empty-title">{title}</p>
      {children ? <p className="muted small m0">{children}</p> : null}
    </div>
  );
}

// One table on wide screens, one card per row on small screens.
// The first column is the card title. Later columns use their header as a label.
export function DataTable({ columns, rows, rowKey, empty, rowClass }) {
  return (
    <div className="table-wrap">
      <table className="table table-cards">
        <thead>
          <tr>
            {columns.map((column) => <th key={column.key}>{column.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr className="empty-row"><td colSpan={columns.length}><EmptyState title={empty} /></td></tr>
          ) : rows.map((row) => (
            <tr key={rowKey(row)} className={rowClass ? rowClass(row) : undefined}>
              {columns.map((column, index) => (
                <td key={column.key} data-label={column.label} className={index === 0 ? 'card-title' : undefined}>
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
