// A post as the Markdown document published beside its page (/blog/<slug>.md),
// for agents, LLMs and feed tools. The build writes one per post and the dev
// server answers with the same text.
import { isoDate } from '../src/lib/metadata.js';

export const postMarkdown = (post) =>
  [
    `# ${post.title}`,
    '',
    [isoDate(post.date), (post.tags || []).join(', ')].filter(Boolean).join(' · '),
    post.description ? `\n> ${post.description}\n` : '',
    post.body.trim(),
    '',
  ].join('\n');
