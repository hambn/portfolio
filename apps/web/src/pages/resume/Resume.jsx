// Resume.jsx — printable CV, integrated into the SPA router
import './resume.css';
import React from 'react';
import { useContent } from '../../hooks/useContent.js';
import ErrorState from '../../components/ErrorState.jsx';
import Icon from '../../components/Icon.jsx';
import { skillGroups } from '../../lib/skills.js';
import { EXTERNAL } from '../../lib/external.js';

function ResumeEntry({
  role,
  degree,
  company,
  school,
  location,
  start,
  end,
  description,
  employment,
}) {
  const active = end === 'present';

  return (
    <div className="resume-entry">
      <div className="resume-entry-head">
        <h3 className="resume-entry-title">{role || degree}</h3>
        <span className="resume-entry-dates">
          {start} – <span className={active ? 'is-active' : undefined}>{end}</span>
        </span>
      </div>

      <div className="resume-entry-meta">
        <span className="resume-entry-org">{company || school}</span>
        {employment && <span>{employment}</span>}
        {location && <span>{location}</span>}
      </div>

      {description &&
        (Array.isArray(description) ? (
          <ul className="resume-entry-text">
            {description.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : (
          <p className="resume-entry-text">{description}</p>
        ))}
    </div>
  );
}

function ResumeSection({ label, children }) {
  return (
    <section className="resume-section">
      <h2 className="resume-label">{label}</h2>
      <div>{children}</div>
    </section>
  );
}

const entries = (items) => items.map((item, i) => <ResumeEntry key={i} {...item} />);

export default function Resume() {
  const sources = [useContent('resume'), useContent('profile'), useContent('links')];
  const [resume, profile, links] = sources.map((source) => source.data);
  const error = sources.some((source) => source.error);
  // What already loaded answers from PortfolioData's cache, so only the
  // failed request goes out again.
  const retry = () => sources.forEach((source) => source.retry());

  const experience = resume?.items?.filter((i) => i.type === 'work') || [];
  const education = resume?.items?.filter((i) => i.type === 'education') || [];
  const skills = skillGroups(resume?.skills);

  const contactItems = [
    links?.email && {
      icon: 'mail',
      href: 'mailto:' + links.email.address,
      text: links.email.address,
    },
    links?.github && {
      icon: 'github',
      href: links.github.url,
      text: 'github.com/' + (links.github.username || ''),
    },
    links?.telegram && {
      icon: 'telegram',
      href: links.telegram.url,
      text: 't.me/' + (links.telegram.handle || ''),
    },
    links?.linkedin && {
      icon: 'linkedin',
      href: links.linkedin.url,
      text: 'linkedin.com/in/' + (links.linkedin.handle || ''),
    },
  ].filter(Boolean);

  return (
    <main className="resume-main">
      {error && (
        <div className="resume-error">
          <ErrorState message="failed to load resume data." onRetry={retry} />
        </div>
      )}
      <header className="resume-header">
        <div>
          <h1 className="resume-name">{profile?.name || ''}</h1>
          <p className="resume-role">{profile?.title || ''}</p>
        </div>
        <button type="button" className="resume-print-btn" onClick={() => window.print()}>
          <Icon name="printer" />
          print / save pdf
        </button>
        {contactItems.length > 0 && (
          <ul className="resume-contact">
            {contactItems.map(({ icon, href, text }) => (
              <li key={icon}>
                <a href={href} {...EXTERNAL}>
                  <Icon name={icon} />
                  {text}
                </a>
              </li>
            ))}
          </ul>
        )}
      </header>

      {profile?.bio && <p className="resume-bio">{profile.bio}</p>}

      {experience.length > 0 && (
        <ResumeSection label="experience">{entries(experience)}</ResumeSection>
      )}
      {education.length > 0 && (
        <ResumeSection label="education">{entries(education)}</ResumeSection>
      )}
      {skills.length > 0 && (
        <ResumeSection label="skills">
          <ul className="resume-skills">
            {skills.map(({ label, items }) => (
              <li key={label}>
                <span className="resume-skills-area">{label}</span>
                {items.join(', ')}
              </li>
            ))}
          </ul>
        </ResumeSection>
      )}
    </main>
  );
}
