// GitLab card. With `apiEndpoint` set in links.json the profile and the year's
// activity come from this site's API; without it, or when the API is down, the
// visitor's browser asks gitlab.com for the profile itself. GitLab's calendar
// cannot be read cross-origin, so the activity graph needs the API and is
// simply left out without it. The repositories come from the feed the projects
// page uses.
import { apiUrl, cardImage } from '../../../lib/api.js';
import './GitLabCard.css';
import React, { useMemo } from 'react';
import { GITLAB_ORIGIN, gitlabPaths } from '@portfolio/shared/gitlab';
import { useCollapsed } from '../../../hooks/useCollapsed.js';
import { useCardSource } from '../../../hooks/useCardSource.js';
import { useSiteCard } from '../../../lib/siteFeed.js';
import { useCardFeed } from '../LinksFeed.jsx';
import { ContribGraph, useContributions } from '../../../components/card/ContribGraph.jsx';
import { CardBody, CardHeader } from '../CardFrame.jsx';
import { collapsedKey } from '../cardJump.js';
import LazyImage from '../../../components/LazyImage.jsx';
import { BRAND_ICON } from '../brandIcons.js';
import { EXTERNAL } from '../../../lib/external.js';

export const AVATAR = 52;

const Mark = ({ size, className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    width={size}
    height={size}
    className={className}
    aria-hidden="true"
  >
    <path d={BRAND_ICON.gl} />
  </svg>
);

const MONTH = new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const updated = (repo) => {
  const date = new Date(repo.pushedAt);
  return Number.isNaN(date.getTime()) ? 'repository' : `updated ${MONTH.format(date)}`;
};

// Both sources answer with GitLab's own user list (empty when the profile is private).
const hasUser = (list) => Array.isArray(list) && (list.length === 0 || Boolean(list[0]?.username));

export const GitLabCard = React.memo(function GitLabCard({ username, url, api = false }) {
  const [collapsed] = useCollapsed(collapsedKey('gl'));
  const href = url || `${GITLAB_ORIGIN}/${username}`;
  const direct = useMemo(
    () =>
      username
        ? async (signal) => {
            const response = await fetch(`${GITLAB_ORIGIN}${gitlabPaths.users(username)}`, {
              signal,
            });
            if (!response.ok) throw new Error(`gitlab ${response.status}`);
            return response.json();
          }
        : null,
    [username],
  );
  const { data, origin } = useCardSource({
    api: api && username ? apiUrl(`/gitlab?username=${encodeURIComponent(username)}`) : null,
    seed: useCardFeed('gitlab'),
    direct,
    enabled: !collapsed,
    cacheKey: username ? `gl:direct:v1:${username}` : null,
    valid: hasUser,
  });
  const profile = data?.[0] || null;
  const activity = useContributions({ host: 'gitlab', username, api, enabled: !collapsed });
  const projects = useSiteCard('projects');
  const repos = (projects.data?.sections || [])
    .filter((section) => section.host === 'gitlab')
    .flatMap((section) => section.repos)
    .slice(0, 4);

  return (
    <div className="gl-card link-card">
      <CardHeader id="gl" label="GitLab" href={href} />
      <CardBody id="gl" collapsed={collapsed}>
        <div className="gl-profile">
          {profile?.avatar_url ? (
            <a
              href={href}
              {...EXTERNAL}
              className="gl-avatar-link"
              aria-label={`${profile.name || username} on GitLab`}
            >
              <LazyImage
                src={cardImage(profile.avatar_url, AVATAR, origin === 'direct')}
                alt=""
                width={AVATAR}
                height={AVATAR}
                className="gl-avatar"
              />
            </a>
          ) : (
            <span className="gl-avatar">
              <Mark size={26} />
            </span>
          )}
          <div className="gl-ident">
            <a
              href={href}
              {...EXTERNAL}
              className="gl-name"
              aria-label={`${profile?.name || username} on GitLab`}
            >
              {profile?.name || username}
            </a>
            <div className="gl-handle">@{profile?.username || username}</div>
          </div>
          <a href={href} {...EXTERNAL} className="gl-open">
            <Mark size={13} />
            <span>Profile</span>
          </a>
        </div>
        {repos.length > 0 && (
          <ul className="gl-repos">
            {repos.map((repo) => (
              <li key={repo.id}>
                <a className="gl-repo" href={repo.repo} {...EXTERNAL}>
                  <span className="gl-repo-tile" aria-hidden="true">
                    {repo.name[0].toUpperCase()}
                  </span>
                  <span className="gl-repo-copy">
                    <span className="gl-repo-name">{repo.name}</span>
                    <span className="gl-repo-meta">{updated(repo)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <ContribGraph data={activity.data} loading={activity.loading} />
      </CardBody>
    </div>
  );
});
