import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { LoadError, Loading, Tag } from '../../components/ui';
import { isNativeApp } from '../../native/platform';

const RISK = { low: 'ok', medium: 'warn', high: 'err' };

export default function Predictions() {
  const { t, pick } = useLanguage();
  const { data, error, loading, reload } = useFetch('/predictions/me');
  const native = isNativeApp();
  if (loading) return <Loading />;
  if (error || data == null) return <LoadError error={error} onRetry={reload} />;
  const card = native ? 'native-card' : 'card';
  const grad = data.graduation;
  return (
    <div className={native ? 'native-stack' : 'stack'}>
      <section className={card}>
        <h2 className="m0">{t('pred.graduation')}</h2>
        <div className={native ? 'native-score-grid' : 'grid-3 gap-top'}>
          <p className="m0"><span className="muted">{t('pred.remaining')}</span><br /><strong>{grad.remaining}</strong></p>
          <p className="m0"><span className="muted">{t('pred.terms')}</span><br /><strong>{grad.remainingTerms}</strong></p>
          <p className="m0"><span className="muted">{t('pred.load')}</span><br /><strong>{grad.averageLoad}</strong></p>
          <p className="m0"><span className="muted">{t('pred.date')}</span><br /><strong>{grad.expectedDate || '—'}</strong></p>
        </div>
        <p className="muted small">{grad.creditsEarned}/{grad.creditsRequired}</p>
      </section>
      {data.courses.length === 0 && <p className="muted">{t('pred.none')}</p>}
      {data.courses.map((course) => (
        <article key={course.offeringId} className={card}>
          <div className="row between">
            <div>
              <span className="native-code">{course.code}</span>
              <strong>{pick(course.name_ar, course.name_en)}</strong>
            </div>
            <Tag kind={RISK[course.risk] || 'muted'}>{t('pred.' + course.risk)}</Tag>
          </div>
          <p className="m0">{course.letter} · {course.predictedTotal}</p>
          <p className="muted small">{t('pred.confidence')}: {t('pred.' + course.confidence)}</p>
          {course.reasons.length > 0 && (
            <ul className="muted small">
              {course.reasons.map((reason) => <li key={reason}>{t('pred.reason.' + reason)}</li>)}
            </ul>
          )}
        </article>
      ))}
    </div>
  );
}
