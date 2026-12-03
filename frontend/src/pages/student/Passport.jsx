import { FetchBody, Meter } from '../../components/ui';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { isNativeApp } from '../../native/platform';

export default function Passport() {
  const { t, pick } = useLanguage();
  const query = useFetch('/features/passport/me');
  const card = isNativeApp() ? 'native-card' : 'card';
  return (
    <FetchBody loading={query.loading} error={query.error} data={query.data} onRetry={query.reload}>
      {(tracks) => (
        <div className={isNativeApp() ? 'native-stack' : 'stack'}>
          <section className={card}><h2 className="m0">{t('feat.passport')}</h2><p className="muted">{t('feat.passportLead')}</p></section>
          {tracks.map((track) => (
            <article key={track.code} className={card}>
              <div className="row between"><strong>{pick(track.name_ar, track.name_en)}</strong><span>{track.percent}%</span></div>
              <Meter value={track.percent} />
              {(track.skills || []).map((skill) => (
                <p key={skill.code} className="m0 small">{pick(skill.name_ar, skill.name_en)} · {Math.round(skill.earned * 100)}%</p>
              ))}
            </article>
          ))}
        </div>
      )}
    </FetchBody>
  );
}
