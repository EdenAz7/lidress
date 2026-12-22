import { Component } from 'react';
import Icon from './Icon.jsx';
import { SUPPORT_EMAIL } from '../config.js';
import { t } from '../lib/i18n.js';
import { reportError } from '../lib/errors.js';

// Shown instead of a white page when something in a page breaks. `where` changes with the address,
// so moving to another page clears it.
export default class ErrorBoundary extends Component {
  state = { broken: false };

  static getDerivedStateFromError() { return { broken: true }; }

  componentDidCatch(error) { console.error(error); reportError('page', error); }

  componentDidUpdate(prev) {
    if (this.state.broken && prev.where !== this.props.where) this.setState({ broken: false });
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="page pad">
        <div className="empty" role="alert">
          <span className="empty-icon"><Icon name="info" size={36} /></span>
          <h1 className="h2">{t('משהו השתבש')}</h1>
          <p>{t('העמוד לא נטען כמו שצריך. בדרך כלל טעינה מחדש פותרת את זה.')}</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>{t('טעינה מחדש')}</button>
          <a href="#/" className="link-strong" onClick={() => this.setState({ broken: false })}>{t('לעמוד הבית')}</a>
          <p className="small">{t('קורה שוב? כתבי לנו:')} <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr" className="link-strong">{SUPPORT_EMAIL}</a></p>
        </div>
      </main>
    );
  }
}
