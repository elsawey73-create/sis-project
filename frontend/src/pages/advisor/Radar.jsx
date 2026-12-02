import { FetchBody, Tag } from '../../components/ui';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';

const KIND = { low: 'ok', medium: 'warn', high: 'err' };

export default function Radar() {
  const { t, pick } = useLanguage();
  const query = useFetch('/features/radar');
  return (
    <section className="card">
      <h2 className="m0">{t('feat.radar')}</h2>
      <p className="muted">{t('feat.radarLead')}</p>
      <FetchBody loading={query.loading} error={query.error} data={query.data} onRetry={query.reload}>
        {(rows) => (
          <div className="table-wrap">
            <table className="table table-cards">
              <thead><tr><th>{t('student.code')}</th><th>{t('col.name')}</th><th>{t('portal.gpa')}</th><th>{t('feat.absence')}</th><th>{t('feat.score')}</th></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={5} className="muted">{t('portal.none')}</td></tr>}
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="card-title" data-label={t('student.code')}><bdi>{row.student_code}</bdi></td>
                    <td data-label={t('col.name')}>{pick(row.full_name_ar, row.full_name_en)}</td>
                    <td data-label={t('portal.gpa')}>{row.gpa ?? '—'}</td>
                    <td data-label={t('feat.absence')}>{row.absencePct}%</td>
                    <td data-label={t('feat.score')}><Tag kind={KIND[row.level] || 'muted'}>{row.score} · {(row.reasons || []).join(', ')}</Tag></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FetchBody>
    </section>
  );
}
