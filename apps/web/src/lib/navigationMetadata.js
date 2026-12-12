// Only client navigation and the dev server need to build a document head in
// the browser. A regular landing already has the exact build-time metadata.
import { PortfolioData } from './data.js';
import { currentRoute } from './router.js';
import {
  projectListLd,
  routeMetadata,
  updateDocumentMetadata,
  updateNotFoundMetadata,
} from './metadata.js';

async function projectList() {
  const [content, { featuredProjects }] = await Promise.all([
    PortfolioData.getProjects(),
    import('@portfolio/shared/projects'),
  ]);
  return projectListLd(featuredProjects(content));
}

async function linkService(slug, profile) {
  const [links, { findLinkService }] = await Promise.all([
    PortfolioData.getLinks(),
    import('./linksDirectory.js'),
  ]);
  return findLinkService(links, slug, profile);
}

export async function syncNavigationMetadata(route, page) {
  const profile = await PortfolioData.getProfile();
  const posts = page === 'blog' ? await PortfolioData.getBlogIndex() : [];
  const slug = route.split('/')[1];
  const service = page === 'links' && slug ? await linkService(slug, profile) : undefined;
  const meta = page && routeMetadata(route, profile, posts, service);
  const mainEntity = page === 'projects' ? await projectList().catch(() => undefined) : undefined;
  // A slow lookup must never overwrite a newer navigation.
  if (currentRoute() !== route) return;
  if (!meta) return updateNotFoundMetadata(profile);
  updateDocumentMetadata(meta, profile, posts, mainEntity, PortfolioData.peek('person'));
}
