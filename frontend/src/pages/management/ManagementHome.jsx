import { Link } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { FetchBody } from '../../components/ui';
import Heatmap from '../admin/Heatmap';

export default function ManagementHome() {
  const { t } = useLanguage();
  const query = useFetch('/features/overview');
  return (
    <div className="stack">
      <FetchBody loading={query.loading} error={query.error} data={query.data} onRetry={query.reload}>
        {(data) => (
          <section className="card">
            <h2 className="m0">{t('feat.management')}</h2>
            <div className="grid-3">
              <p><span className="muted">{t('nav.users')}</span><br /><strong>{data.students}</strong></p>
              <p><span className="muted">{t('nav.offerings')}</span><br /><strong>{data.sections}</strong></p>
              <p><span className="muted">{t('feat.balance')}</span><br /><strong>{Math.round(data.balance)}</strong></p>
              <p><span className="muted">{t('feat.radar')}</span><br /><strong>{data.highRisk}</strong></p>
              <p><span className="muted">{t('feat.pending')}</span><br /><strong>{data.pendingApplications}</strong></p>
              <p><span className="muted">{t('feat.underused')}</span><br /><strong>{data.underusedRooms}</strong></p>
            </div>
            <p className="muted">{t('feat.peak')}: {data.peak?.hour}:00</p>
            <Link to="/regulations">{t('feat.regulations')}</Link>
          </section>
        )}
      </FetchBody>
      <Heatmap />
    </div>
  );
}
