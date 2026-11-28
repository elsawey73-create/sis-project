import { useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { bleCoverage } from './beacon';
import { isAndroidApp, prepareBeacon, readBeaconStatus } from './beaconScan';

export default function BleStatus() {
  const { t } = useLanguage();
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!isAndroidApp()) return undefined;
    let alive = true;
    const tick = () => readBeaconStatus().then((next) => { if (alive) setStatus(next); }).catch(() => {});
    prepareBeacon().then((next) => { if (alive) setStatus(next); }).catch(() => {});
    const id = setInterval(tick, 3000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  if (!isAndroidApp()) return <p className="muted small">{t('att.bleWeb')}</p>;
  if (!status) return <p className="muted small">{t('att.bleWaiting')}</p>;
  let text = t('att.bleWaiting');
  if (status.error === 'permission' || status.permission === false) text = t('att.bleDenied');
  else if (status.error === 'unsupported' || status.supported === false) text = t('att.bleUnsupported');
  else if (status.error === 'off' || status.enabled === false) text = t('att.bleOff');
  else if (status.error === 'failed') text = t('att.bleFailed');
  else if (status.advertising) text = t('att.bleOn');
  return <p className="muted small">{text}</p>;
}

export function BleCoverage({ students }) {
  const { t } = useLanguage();
  const coverage = bleCoverage(students);
  return (
    <p className="muted small">
      {t('att.bleVerified')}: {coverage.count}
      {coverage.weakest == null ? '' : ` · ${t('att.bleWeakest')} ${coverage.weakest} dBm · ${t('att.bleStrongest')} ${coverage.strongest} dBm`}
      {coverage.count === 0 ? ` · ${t('att.bleNone')}` : ''}
      {coverage.weak > 0 ? ` · ${t('att.bleHeardWeak')}: ${coverage.weak}` : ''}
    </p>
  );
}
