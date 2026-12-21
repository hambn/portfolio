// Projects.jsx — featured projects from content, then every public repository
// per git host.
//
// The featured cards render from content/projects/projects.json alone, so the
// page is complete in the prerendered HTML. The `projects` entry of the site's
// one API request (lib/siteFeed.js) then fills in what the hosts know (stars,
// language, homepage) and the per-host listings; the page makes a request of
// its own only when no other page has already. The API answers from its own
// hourly snapshot, and the last answer is kept in localStorage, so a slow or
// rate-limited git host is never something a visitor waits on. When the API
// itself cannot be reached, the visitor's browser lists the hosts directly
// (directProjects.js), so the page still fills in.
import React, { useEffect, useMemo, useState } from 'react';
import { GIT_HOSTS, featuredProjects, projectAccounts } from '@portfolio/shared/projects';
import { PortfolioData } from '../../lib/data.js';
import { useContent } from '../../hooks/useContent.js';
import { useFlip } from '../../hooks/useFlip.js';
import { ago } from '../../lib/ago.js';
import { ensureCards, ensureProjects, useSiteCard } from '../../lib/siteFeed.js';
import { storage } from '../../lib/storage.js';
import Icon from '../../components/Icon.jsx';
import SearchField from '../../components/SearchField.jsx';
import './projects.css';
import { loadProjectsDirect } from './directProjects.js';
import { LANG_COLORS } from '../../lib/languages.js';
import { EXTERNAL } from '../../lib/external.js';

const STORAGE_KEY = 'projects:v1';
const DIRECT_TTL_MS = 3600 * 1000;

const hostname = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};

/** A stored API answer, or null. Anything not shaped like one is ignored. */
function stored() {
  try {
    const value = JSON.parse(storage.get(STORAGE_KEY) || 'null');
    return Array.isArray(value?.featured) && Array.isArray(value?.sections) ? value : null;
  } catch {
    return null;
  }
}

/**
 * What to show: content decides the featured cards and their order, and the
 * API answer (live or stored) only adds what the hosts report. A stored answer
 * from before a content edit therefore never brings an old card back.
 */
function view(content, answer) {
  if (!content) return answer;
  const known = new Map((answer?.featured || []).map((project) => [project.id, project]));
  for (const section of answer?.sections || [])
    for (const repo of section.repos) if (!known.has(repo.id)) known.set(repo.id, repo);
  return {
    updatedAt: answer?.updatedAt ?? null,
    featured: featuredProjects(content, (id) => known.get(id)),
    sections: answer?.sections || [],
    unavailable: answer?.unavailable || [],
  };
}

const HOST_ORDER = Object.keys(GIT_HOSTS);
const sameAccount = (a, b) => a.host === b.host && a.username === b.username;
const SORTS = [
  { id: 'interest', label: 'top' },
  { id: 'pushed', label: 'updated' },
];
const sortRepos = (repos, sort) => {
  if (sort === 'pushed')
    return [...repos].sort((a, b) => (b.pushedAt || '').localeCompare(a.pushedAt || ''));
  return repos;
};

/**
 * A new answer with some hosts still unavailable keeps those hosts' sections
 * from the last answer this browser saw, so a host that is briefly down does
 * not vanish from the page (or from what is stored for next time).
 */
function merge(data, last) {
  const unavailable = Array.isArray(data.unavailable) ? data.unavailable : [];
  const kept = (last?.sections || []).filter(
    (section) =>
      unavailable.some((account) => sameAccount(account, section)) &&
      !data.sections.some((fresh) => sameAccount(fresh, section)),
  );
  if (!kept.length) return { ...data, unavailable };
  return {
    ...data,
    sections: [...data.sections, ...kept].sort(
      (a, b) => HOST_ORDER.indexOf(a.host) - HOST_ORDER.indexOf(b.host),
    ),
    unavailable: unavailable.filter(
      (account) => !kept.some((section) => sameAccount(account, section)),
    ),
  };
}

const hostLabel = (host) => GIT_HOSTS[host]?.label.toLowerCase() || host;
const langColor = (name) => ({ background: LANG_COLORS[name] || '#888' });
const websiteOf = (project) =>
  project.homepage && project.homepage !== project.repo ? project.homepage : null;

/** The description, unless it only says the repository's name again. */
const descriptionOf = ({ name, description }) => {
  const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  return description && plain(description) !== plain(name) ? description : null;
};

/** Language, flags and last push: the facts both layouts end with. */
function Facts({ project }) {
  return (
    <>
      {project.archived && <span className="project-flag">archived</span>}
      {project.fork && <span className="project-flag">fork</span>}
      {project.language && (
        <span className="project-lang">
          <span className="project-dot" style={langColor(project.language)} />
          {project.language}
        </span>
      )}
      {project.pushedAt && (
        <time className="project-pushed" dateTime={project.pushedAt}>
          {ago(project.pushedAt)}
        </time>
      )}
    </>
  );
}

function FeaturedCard({ project }) {
  const site = websiteOf(project);
  // The title goes to the repository; a manual project without one goes to its site.
  const primary = project.repo || site;
  const description = descriptionOf(project);
  return (
    <li className="project-card">
      <h3 className="project-name">
        {primary ? (
          <a href={primary} {...EXTERNAL}>
            {project.name}
            <Icon name="arrow-up-right" className="icon-nudge is-out" />
          </a>
        ) : (
          project.name
        )}
      </h3>
      {description && <p className="project-desc">{description}</p>}
      {project.topics.length > 0 && (
        <ul className="project-topics" aria-label="topics">
          {project.topics.slice(0, 4).map((topic) => (
            <li key={topic}>{topic}</li>
          ))}
        </ul>
      )}
      <div className="project-foot">
        <Facts project={project} />
      </div>
      {(site || project.repo) && (
        <div className="project-links">
          {site && (
            <a href={site} {...EXTERNAL}>
              <Icon name="globe" />
              {hostname(site) || 'website'}
            </a>
          )}
          {project.repo && project.host && (
            <a href={project.repo} {...EXTERNAL}>
              <Icon name={project.host} />
              source
            </a>
          )}
        </div>
      )}
    </li>
  );
}

function RepoRow({ repo }) {
  const site = websiteOf(repo);
  const description = descriptionOf(repo);
  return (
    <li className="repo-row">
      <div className="repo-main">
        <h3 className="project-name">
          <a href={repo.repo} {...EXTERNAL}>
            {repo.name}
          </a>
        </h3>
        {site && (
          <a className="repo-site" href={site} {...EXTERNAL}>
            <Icon name="globe" />
            {hostname(site) || 'website'}
          </a>
        )}
        {description && <p className="project-desc">{description}</p>}
      </div>
      <div className="repo-facts">
        <Facts project={repo} />
      </div>
    </li>
  );
}

/** How much of the list each language makes up, in the chips' colours. */
function LanguageBar({ languages, selected }) {
  return (
    <div className="lang-bar" data-filtered={selected ? '' : undefined} aria-hidden="true">
      {languages.map(([name, count]) => (
        <span
          key={name}
          className={name === selected ? 'is-on' : undefined}
          style={{ ...langColor(name), flexGrow: count }}
        />
      ))}
    </div>
  );
}

/** Rows the size of the real ones, while the first answer is on its way. */
function PendingRows() {
  return (
    <div className="projects-host" role="status">
      <span className="sr-only">loading repositories…</span>
      <div className="projects-host-head" aria-hidden="true" />
      <ul className="repo-list" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="repo-row is-pending">
            <span />
            <span />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Projects() {
  // First render is content only, exactly what the prerendered HTML holds.
  const { data: content } = useContent('projects');
  const [answer, setAnswer] = useState(null);
  // Fresh from the visit's one API request when another page already made it;
  // otherwise this asks for it now (during render, so the entry reads as
  // pending rather than missing on the way in).
  useMemo(ensureProjects, []);
  const feed = useSiteCard('projects');
  const body = feed.status === 'ready' ? feed.data : null;
  const usable = Array.isArray(body?.featured) && Array.isArray(body?.sections);

  // 'loading' | 'failed' | null: the git hosts asked directly, when the API
  // had no listing to give.
  const [direct, setDirect] = useState(null);
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState('');
  const [sort, setSort] = useState('interest');
  const [listRef, capture] = useFlip('.repo-row');
  const refine = (change) => {
    capture();
    change();
  };

  useEffect(() => {
    if (feed.status === 'pending') {
      // The last answer this browser saw, shown while the new one is on its
      // way. Read after hydration so the first render matches the HTML.
      const last = stored();
      if (last) setAnswer((current) => current || last);
      setDirect(null);
      return undefined;
    }
    if (usable) {
      const data = merge(body, stored());
      setDirect(null);
      setAnswer(data);
      // Only an answer that carries host data is worth keeping for next time.
      if (data.updatedAt) storage.set(STORAGE_KEY, JSON.stringify(data));
      return undefined;
    }
    // The API is unreachable. The featured cards and the account links come
    // from content, and the git hosts are asked for the listings themselves,
    // at most once an hour per browser (GitHub allows 60 anonymous requests).
    let alive = true;
    const last = stored();
    if (last) setAnswer((current) => current || last);
    if (last && Date.now() - Date.parse(last.updatedAt) < DIRECT_TTL_MS) return undefined;
    setDirect('loading');
    PortfolioData.getProjects()
      .then(loadProjectsDirect)
      .then((data) => {
        if (!alive) return;
        const merged = merge(data, stored());
        setDirect(null);
        setAnswer(merged);
        storage.set(STORAGE_KEY, JSON.stringify(merged));
      })
      .catch(() => {
        if (alive) setDirect('failed');
      });
    return () => {
      alive = false;
    };
  }, [feed, body, usable]);

  // 'failed' only matters when nothing is stored either, because otherwise
  // the page already shows the last answer.
  const status =
    feed.status === 'pending' || direct === 'loading' ? 'loading' : usable ? 'ready' : 'failed';
  const shown = useMemo(() => view(content, answer), [content, answer]);
  const featured = shown?.featured || [];
  const rawSections = useMemo(
    () => (shown?.sections || []).filter((section) => section.repos?.length),
    [shown],
  );
  const languages = useMemo(() => {
    const counts = new Map();
    for (const section of rawSections) {
      for (const repo of section.repos) {
        if (repo.language) counts.set(repo.language, (counts.get(repo.language) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [rawSections]);
  const filtering = Boolean(query.trim() || language || sort !== 'interest');
  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rawSections
      .map((section) => {
        const filtered = section.repos.filter((repo) => {
          if (language && repo.language !== language) return false;
          if (!q) return true;
          return `${repo.name} ${repo.description || ''} ${repo.language || ''} ${(repo.topics || []).join(' ')}`
            .toLowerCase()
            .includes(q);
        });
        return { ...section, repos: sortRepos(filtered, sort) };
      })
      .filter((section) => section.repos.length > 0);
  }, [rawSections, query, language, sort]);
  const totalRepos = rawSections.reduce((sum, s) => sum + s.repos.length, 0);
  const shownRepos = sections.reduce((sum, s) => sum + s.repos.length, 0);
  const accounts = projectAccounts(content);
  const pending = !rawSections.length && status === 'loading' && (accounts.length > 0 || !content);
  const unreachable = !rawSections.length && direct === 'failed';
  // Hosts the API has not heard from yet, while others are already listed.
  const waiting = rawSections.length ? shown?.unavailable || [] : [];

  return (
    <main className="projects-page">
      <header className="page-head">
        <div>
          <h1 className="page-title">projects</h1>
          {accounts.length > 0 && (
            <p className="page-sub">
              the ones worth a look, then everything public on{' '}
              {accounts.map((account) => GIT_HOSTS[account.host].label).join(' and ')}.
            </p>
          )}
        </div>
      </header>

      {featured.length > 0 && (
        <section className="projects-section" aria-labelledby="projects-featured">
          <div className="projects-section-head">
            <h2 id="projects-featured">featured</h2>
          </div>
          <ul className="project-grid">
            {featured.map((project) => (
              <FeaturedCard key={project.id} project={project} />
            ))}
          </ul>
        </section>
      )}

      {rawSections.length > 0 && (
        <div className="projects-controls">
          <div className="projects-toolbar">
            <SearchField
              value={query}
              onChange={(value) => refine(() => setQuery(value))}
              label="filter repositories"
              placeholder={`filter ${totalRepos} repositories...`}
            />
            <div
              className="projects-sort"
              data-sort={sort}
              role="group"
              aria-label="sort repositories"
            >
              {SORTS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="projects-sort-option"
                  aria-pressed={sort === option.id}
                  onClick={() => refine(() => setSort(option.id))}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {languages.length > 1 && <LanguageBar languages={languages} selected={language} />}
          {languages.length > 1 && (
            <div className="projects-langs" role="group" aria-label="filter by language">
              {languages.map(([name, count]) => {
                const on = language === name;
                return (
                  <button
                    key={name}
                    type="button"
                    className={`projects-chip${on ? ' is-on' : ''}`}
                    aria-pressed={on}
                    onClick={() => refine(() => setLanguage(on ? '' : name))}
                  >
                    <span className="project-dot" style={langColor(name)} />
                    {name}
                    <span className="projects-chip-count">{count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {filtering && (
            <p className="projects-filter-status" role="status">
              showing {shownRepos} of {totalRepos} repositories
              <button
                type="button"
                className="projects-reset"
                onClick={() =>
                  refine(() => {
                    setQuery('');
                    setLanguage('');
                    setSort('interest');
                  })
                }
              >
                reset
              </button>
            </p>
          )}
        </div>
      )}

      {rawSections.length > 0 && sections.length === 0 && (
        <p className="projects-note">no repositories match that filter.</p>
      )}

      <div ref={listRef}>
        {sections.map((section) => (
          <section
            key={section.host}
            className="projects-host"
            aria-labelledby={`projects-${section.host}`}
          >
            <header className="projects-host-head">
              <Icon name={section.host} />
              <h2 id={`projects-${section.host}`}>{hostLabel(section.host)}</h2>
              <a
                className="projects-account"
                href={section.url}
                target="_blank"
                rel="noopener noreferrer me"
              >
                @{section.username}
                <Icon name="arrow-up-right" className="icon-nudge is-out" />
              </a>
              <span className="projects-count">
                {section.repos.length} {section.repos.length === 1 ? 'repo' : 'repos'}
              </span>
            </header>
            <ul className="repo-list">
              {section.repos.map((repo) => (
                <RepoRow key={repo.id} repo={repo} />
              ))}
            </ul>
          </section>
        ))}
      </div>

      {waiting.length > 0 && (
        <p role="status" className="projects-note">
          {waiting.map((account) => (
            <span key={account.host}>
              {hostLabel(account.host)} is not answering right now —{' '}
              <a href={account.url} target="_blank" rel="noopener noreferrer me">
                @{account.username}
                <Icon name="arrow-up-right" className="icon-nudge is-out" />
              </a>
            </span>
          ))}
        </p>
      )}

      {pending && <PendingRows />}

      {unreachable && (
        <p role="status" className="projects-note">
          the repository list is unavailable right now.{' '}
          {accounts.map((account) => (
            <a key={account.host} href={account.url} target="_blank" rel="noopener noreferrer me">
              {hostLabel(account.host)}
              <Icon name="arrow-up-right" className="icon-nudge is-out" />
            </a>
          ))}
          <button
            type="button"
            className="error-state-retry"
            onClick={() => ensureCards(['projects'], { force: true })}
          >
            retry
          </button>
        </p>
      )}
    </main>
  );
}
