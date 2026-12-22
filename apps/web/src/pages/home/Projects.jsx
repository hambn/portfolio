import React from 'react';
import { featuredProjects } from '@portfolio/shared/projects';
import Icon from '../../components/Icon.jsx';
import { EXTERNAL } from '../../lib/external.js';
import { followRoute, routeHref } from '../../lib/router.js';
import SectionHead from './SectionHead.jsx';

// The featured projects, one line each, from content alone: what the git hosts
// know about them (stars, language, last push) is the projects page's job.
export default function Projects({ content }) {
  const projects = featuredProjects(content);
  if (!projects.length) return null;

  const all = (
    <a href={routeHref('projects')} onClick={followRoute('projects')} className="link-quiet">
      all projects
      <Icon name="arrow-right" className="icon-nudge" />
    </a>
  );

  return (
    <div className="home-section">
      <SectionHead command="ls featured/" action={all}>
        <span className="sr-only"> projects</span>
      </SectionHead>
      <ul className="home-list">
        {projects.map(({ id, name, description, homepage, repo }) => (
          <li key={id}>
            <a href={repo || homepage} {...EXTERNAL}>
              <span className="home-list-title">{name}</span>
              <span className="home-list-about">{description}</span>
              <Icon name="arrow-up-right" className="home-list-end icon-nudge is-out" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
