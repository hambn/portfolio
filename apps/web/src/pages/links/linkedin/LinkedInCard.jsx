import './LinkedInCard.css';
import React, { useState } from 'react';
import { apiUrl } from '../../../lib/api.js';
import { usePolledJSON } from '../../../hooks/usePolledJSON.js';
import { useCardFeed } from '../LinksFeed.jsx';
import { useCollapsed } from '../../../hooks/useCollapsed.js';
import { CardBody, CardHeader } from '../CardFrame.jsx';
import { collapsedKey } from '../cardJump.js';
import LazyImage from '../../../components/LazyImage.jsx';
import { linkedinUsername } from '@portfolio/shared/linkedin';
import { BRAND_ICON } from '../brandIcons.js';
import { EXTERNAL } from '../../../lib/external.js';
const LI_ICON = BRAND_ICON.li;

export const LinkedInCard = React.memo(function LinkedInCard({ handle, url, apiEndpoint }) {
  const configuredUsername = linkedinUsername(handle || url);
  return (
    <LinkedInProfile
      key={configuredUsername}
      username={configuredUsername}
      apiEndpoint={apiEndpoint}
    />
  );
});

function LinkedInProfile({ username, apiEndpoint }) {
  const [profile, setProfile] = useState(null);
  const [failedAvatar, setFailedAvatar] = useState(null);
  const [failedBanner, setFailedBanner] = useState(null);
  const [collapsed] = useCollapsed(collapsedKey('li'));
  const href = username ? `https://www.linkedin.com/in/${username}/` : 'https://www.linkedin.com';
  const endpoint = new URL(
    apiEndpoint || apiUrl('/linkedin'),
    globalThis.location?.origin || 'https://hgh.dev',
  );
  endpoint.searchParams.set('username', username || '');
  const { loading, error } = usePolledJSON(
    username && !collapsed ? endpoint.href : null,
    3600000,
    (data) => {
      if (data?.username === username) setProfile(data);
    },
    useCardFeed('linkedin'),
  );
  const avatar = profile?.avatar ? new URL(profile.avatar, endpoint).href : null;
  const banner = profile?.banner ? new URL(profile.banner, endpoint).href : null;
  // Only what LinkedIn says: the API keeps its last good answer, so there is one
  // even while LinkedIn refuses to be read.
  const name = profile?.name || username || 'LinkedIn';
  const headline = profile?.headline;
  const about = profile?.about;

  return (
    <section className="li-card link-card" aria-label="LinkedIn profile">
      <CardHeader id="li" label="LinkedIn" href={href} />
      <CardBody id="li" collapsed={collapsed}>
        <div className="li-banner">
          {banner && banner !== failedBanner && (
            <LazyImage
              src={banner}
              alt=""
              width="800"
              height="200"
              onError={() => setFailedBanner(banner)}
            />
          )}
        </div>
        <div className="li-identity" aria-busy={loading && !profile}>
          <div className="li-avatar-ring">
            {avatar && avatar !== failedAvatar ? (
              <LazyImage
                className="li-avatar"
                src={avatar}
                alt=""
                width="88"
                height="88"
                onError={() => setFailedAvatar(avatar)}
              />
            ) : (
              <div className="li-avatar li-avatar-fallback" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="40" height="40" fill="currentColor">
                  <path d={LI_ICON} />
                </svg>
              </div>
            )}
          </div>
          <div className="li-intro">
            <div className="li-intro-main">
              <h2 className="li-name" dir="auto">
                {name}
              </h2>
              {headline && (
                <p className="li-headline" dir="auto">
                  {headline}
                </p>
              )}
              {profile?.location && (
                <p className="li-location" dir="auto">
                  {profile.location}
                </p>
              )}
              <p className="li-counts">
                {[
                  profile?.followers != null && `${profile.followers} followers`,
                  profile?.connections != null && `${profile.connections} connections`,
                ]
                  .filter(Boolean)
                  .map((count, index) => (
                    <React.Fragment key={count}>
                      {index > 0 && <span className="li-dot"> · </span>}
                      <span className="li-count">{count}</span>
                    </React.Fragment>
                  ))}
              </p>
            </div>
            {profile?.organizations?.length > 0 && (
              <ul className="li-organizations">
                {profile.organizations.map((organization) => (
                  <li key={organization} dir="auto">
                    {organization}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {!profile && (loading || error) && (
            <p className="sr-only" role="status">
              {loading ? 'Loading profile…' : 'Profile unavailable. You can still open LinkedIn.'}
            </p>
          )}
        </div>
        {about && (
          <section className="li-section">
            <h3>About</h3>
            <p className="li-about" dir="auto">
              {about}
            </p>
          </section>
        )}
        {profile?.languages?.length > 0 && (
          <section className="li-section">
            <h3>Languages</h3>
            <dl className="li-languages">
              {profile.languages.map((language) => (
                <div key={language.name}>
                  <dt dir="auto">{language.name}</dt>
                  {language.proficiency && <dd dir="auto">{language.proficiency}</dd>}
                </div>
              ))}
            </dl>
          </section>
        )}
        <div className="li-buttons">
          <a className="li-button" href={href} {...EXTERNAL}>
            View profile
          </a>
        </div>
      </CardBody>
    </section>
  );
}
