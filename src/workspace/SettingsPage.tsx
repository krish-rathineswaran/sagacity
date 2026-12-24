import { ArrowLeft, LogOut, UserRound } from 'lucide-react';
import type { User } from '../types';
import { formatDate, initials } from '../lib/utils';
import { AdaptiveIntelligenceSection } from './AdaptiveIntelligence';

interface SettingsPageProps {
  user: User;
  onBack: () => void;
  onSignOut: () => void;
}

export function SettingsPage({ user, onBack, onSignOut }: SettingsPageProps) {
  return (
    <div className="sa-page">
      <header className="sa-page-head">
        <div>
          <h1 className="sa-display">Account and workspace.</h1>
          <p className="sa-lede">Manage your account, workspace defaults, and learned preferences.</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          <ArrowLeft size={16} /> Back to dashboard
        </button>
      </header>

      <div className="sa-settings-layout">
        <aside className="sa-stack">
          <section className="sa-card">
            <h2 className="sa-card-title">Account</h2>
            <div className="sa-account-row">
              <span className="avatar" aria-hidden="true">
                {initials(user.name)}
              </span>
              <div>
                <strong>{user.name}</strong>
                <span>{user.email}</span>
              </div>
            </div>
            <dl className="sa-meta-list">
              <div>
                <dt>
                  <UserRound size={14} /> Member since
                </dt>
                <dd>{formatDate(user.createdAt)}</dd>
              </div>
              <div>
                <dt>Plan</dt>
                <dd>Free account</dd>
              </div>
            </dl>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onSignOut}>
              <LogOut size={15} /> Sign out
            </button>
          </section>

          <section className="sa-card">
            <h2 className="sa-card-title">Workspace defaults</h2>
            <p className="sa-card-copy">
              Each project saves its own citation style, panel order, and research preferences. Open a project and use
              Edit brief or the citation style control to change them.
            </p>
            <ul className="sa-plain-list">
              <li>Citation styles: APA 7, MLA 9, Chicago, and IEEE.</li>
              <li>Discovery filters and publication status persist per project.</li>
              <li>Your feedback and rejection reasons update the agent context.</li>
            </ul>
          </section>
        </aside>

        <AdaptiveIntelligenceSection />
      </div>
    </div>
  );
}
