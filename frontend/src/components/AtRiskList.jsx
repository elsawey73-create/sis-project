import { useLanguage } from '../context/LanguageContext';
import useFetch from '../hooks/useFetch';
import { LoadError, Tag } from './ui';

const RISK = { low: 'ok', medium: 'warn', high: 'err' };

export function AtRiskList({ offeringId }) {
  const { t, pick } = useLanguage();
  const list = useFetch(`/predictions/offerings/${offeringId}/at-risk`);
  if (list.loading) return null;
  if (list.error) return <LoadError error={list.error} onRetry={list.reload} />;
  const rows = list.data || [];
  return (
    <section className="gap-top">
      <h3 className="m0">{t('pred.atRisk')}</h3>
      {rows.length === 0 && <p className="muted small">{t('pred.atRiskNone')}</p>}
      <div className="native-stack">
        {rows.map((row) => (
          <article key={row.id} className="native-card">
            <div className="native-card-top">
              <div>
                <strong>{pick(row.full_name_ar, row.full_name_en)}</strong>
                <div className="muted small"><bdi>{row.student_code}</bdi> · {row.course.letter} {row.course.predictedTotal}</div>
              </div>
              <Tag kind={RISK[row.course.risk] || 'muted'}>{t('pred.' + row.course.risk)}</Tag>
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
