import { FetchBody, Meter, Tag } from '../../components/ui';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { isNativeApp } from '../../native/platform';

function rowsOf(plan) {
  const elective = (plan.electives || []).flatMap((group) => group.options.map((option) => ({ ...option, kind: 'elective' })));
  return [
    ...(plan.required || []).map((row) => ({ ...row, kind: 'required' })),
    ...elective,
    ...(plan.project || []).map((row) => ({ ...row, kind: 'project' })),
  ];
}

export default function Audit({ studentId }) {
  const { t, pick } = useLanguage();
  const url = studentId ? `/features/audit/${studentId}` : '/features/audit/me';
  const query = useFetch(url);
  const card = isNativeApp() ? 'native-card' : 'card';
  return (
    <FetchBody loading={query.loading} error={query.error} data={query.data} onRetry={query.reload}>
      {(data) => !data.assigned || !data.plan ? <p className="muted">{t('feat.noProgram')}</p> : (
        <section className={card}>
          <div className="row between">
            <h2 className="m0">{t('feat.audit')}</h2>
            <Tag kind={data.plan.canGraduate ? 'ok' : 'warn'}>{data.plan.percent}%</Tag>
          </div>
          <Meter value={data.plan.percent} label={t('portal.progress')} />
          <p className="muted">{data.plan.earnedCredits} / {data.plan.requiredCredits} · {t('pred.remaining')} {data.plan.remainingCredits}</p>
          <div className="table-wrap">
            <table className="table table-cards">
              <thead><tr><th>{t('col.code')}</th><th>{t('col.course')}</th><th>{t('feat.kind')}</th><th>{t('col.status')}</th></tr></thead>
              <tbody>
                {rowsOf(data.plan).map((row) => (
                  <tr key={`${row.kind}-${row.code}`}>
                    <td className="card-title" data-label={t('col.code')}><strong>{row.code}</strong></td>
                    <td data-label={t('col.course')}>{pick(row.name_ar, row.name_en)}</td>
                    <td data-label={t('feat.kind')}>{t('feat.kind.' + row.kind)}</td>
                    <td data-label={t('col.status')}><Tag kind={row.status === 'completed' ? 'ok' : row.status === 'in_progress' ? 'info' : 'muted'}>{t('feat.status.' + row.status)}</Tag></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </FetchBody>
  );
}
