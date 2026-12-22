import React from 'react';
import { followRoute, routeHref } from '../../lib/router.js';
import { skillGroups } from '../../lib/skills.js';
import SectionHead from './SectionHead.jsx';

// The tools, by area, from resume.json skills{}. One that matches a published
// blog tag links to those posts; the rest stay plain words.
export default function Stack({ skills, blogTags }) {
  const groups = skillGroups(skills);
  if (!groups.length) return null;
  const tags = new Set((blogTags || []).map((t) => t.toLowerCase()));

  return (
    <div className="home-section">
      <SectionHead command="stack --list" />
      <dl className="stack">
        {groups.map(({ label, items }) => (
          <div key={label} className="stack-row">
            <dt>{label}</dt>
            {items.map((skill) => {
              const route = `blog?tag=${encodeURIComponent(skill.toLowerCase())}`;
              return (
                <dd key={skill}>
                  {tags.has(skill.toLowerCase()) ? (
                    <a
                      href={routeHref(route)}
                      onClick={followRoute(route)}
                      title={`posts tagged “${skill}”`}
                    >
                      {skill}
                    </a>
                  ) : (
                    skill
                  )}
                </dd>
              );
            })}
          </div>
        ))}
      </dl>
    </div>
  );
}
