import { Alert, FetchBody, Tag } from '../../components/ui';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { isNativeApp } from '../../native/platform';

export default function Billing({ studentId }) {
  const { t } = useLanguage();
  const query = useFetch(studentId ? `/features/billing/${studentId}` : '/features/billing/me');
  const card = isNativeApp() ? 'native-card' : 'card';
  return (
    <FetchBody loading={query.loading} error={query.error} data={query.data} onRetry={query.reload}>
      {(data) => {
        const current = data.current;
        return (
          <section className={card}>
            <h2 className="m0">{t('feat.billing')}</h2>
            {current?.hold?.blocks_registration ? <Alert>{t('feat.holdBanner')} {current.hold.reason || ''}</Alert> : null}
            {current?.hold?.hides_results ? <Tag kind="err">{t('error.RESULTS_HIDDEN')}</Tag> : null}
            {!current && <p className="muted">{t('feat.noInvoice')}</p>}
            {current && (
              <>
                <div className="grid-3 gap-top">
                  <p><span className="muted">{t('feat.gross')}</span><br /><strong>{current.gross}</strong></p>
                  <p><span className="muted">{t('feat.discount')}</span><br /><strong>{current.discount}</strong></p>
                  <p><span className="muted">{t('feat.balance')}</span><br /><strong>{current.balance}</strong></p>
                </div>
                <p className="muted">{t('col.credits')}: {current.credits} · {current.status}</p>
                <h3>{t('feat.payments')}</h3>
                {(current.payments || []).length === 0 && <p className="muted">{t('feat.noPayments')}</p>}
                {(current.payments || []).map((payment) => (
                  <p key={payment.id} className="m0">{payment.amount} · {payment.method} · {String(payment.paid_at).slice(0, 10)}</p>
                ))}
              </>
            )}
            {(data.scholarships || []).length > 0 && (
              <p className="gap-top">{t('feat.scholarships')}: {data.scholarships.map((item) => item.name).join(', ')}</p>
            )}
          </section>
        );
      }}
    </FetchBody>
  );
}
