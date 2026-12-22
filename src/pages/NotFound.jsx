import { Link } from 'react-router-dom';
import { BottomNav, Empty } from '../components/ui.jsx';
import { useTitle } from '../components/PageFrame.jsx';
import { t } from '../lib/i18n.js';

// An address that doesn't exist (an old link, a typing mistake).
export default function NotFound() {
  useTitle(t('העמוד לא נמצא'));
  return (
    <>
      <main className="page pad">
        <Empty icon="search" title={t('העמוד לא נמצא')} text={t('ייתכן שהקישור ישן או שנפלה בו טעות.')}
          action={<><Link to="/catalog" className="btn btn-primary">{t('לקטלוג')}</Link><Link to="/" className="link-strong">{t('לעמוד הבית')}</Link></>} />
      </main>
      <BottomNav />
    </>
  );
}
