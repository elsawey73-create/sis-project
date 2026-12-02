import { useLanguage } from '../context/LanguageContext';
import useFetch from '../hooks/useFetch';
import { LoadError } from './ui';
import { Avatar, RiskChip } from './ds';

export function AtRiskList({ offeringId }) {
  const { t, pick } = useLanguage();
  const list = useFetch(`/predictions/offerings/${offeringId}/at-risk`);
  if (list.loading) return null;
  if (list.error) return <LoadError error={list.error} onRetry={list.reload} />;
  const rows = list.data || [];
  return (
    <section className="v3-panel">
      <div className="v3-row-between"><h3>{t('pred.atRisk')}</h3></div>
      {rows.length === 0 && <p className="muted small">{t('pred.atRiskNone')}</p>}
      <div className="stack">
        {rows.map((row) => (
          <article key={row.id}>
            <div className="v3-person">
              <Avatar name={pick(row.full_name_ar, row.full_name_en)} />
              <div>
                <strong>{pick(row.full_name_ar, row.full_name_en)}</strong>
                <small><bdi>{row.student_code}</bdi> · {row.course.letter}</small>
              </div>
              <RiskChip risk={row.course.risk}>{t('pred.' + row.course.risk)}</RiskChip>
            </div>
            {row.course.reasons.length > 0 && (
              <p className="muted small">{row.course.reasons.map((reason) => t('pred.reason.' + reason)).join(' · ')}</p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
