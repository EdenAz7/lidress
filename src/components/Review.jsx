import { useState } from 'react';
import Stars from './Stars.jsx';
import ReportSheet from './ReportSheet.jsx';
import { useAuth } from '../lib/auth.jsx';
import { timeAgo } from '../lib/format.js';
import { t } from '../lib/i18n.js';

// One rating, on a dress page or a public profile. Signed-in members can report it to the team.
export default function Review({ rv }) {
  const { user } = useAuth();
  const [report, setReport] = useState(false);
  return (
    <article className="review">
      <div className="row between"><Stars value={rv.stars} size={14} /><span className="muted small">{timeAgo(rv.created_at)}</span></div>
      {rv.body && <p>{rv.body}</p>}
      <div className="row between gap10">
        <span className="muted small">{rv.author?.first_name}{rv.author?.city ? `, ${rv.author.city}` : ''}</span>
        {user && <button type="button" className="btn-link muted small" onClick={() => setReport(true)}>{t("דיווח על הדירוג")}</button>}
      </div>
      <ReportSheet open={report} onClose={() => setReport(false)} targetType="review" targetId={rv.id} title={t("דיווח על דירוג")} />
    </article>
  );
}
