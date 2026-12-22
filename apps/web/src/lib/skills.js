// resume.json keeps skills by area: { "systems": ["linux", …], … }. Pages show
// the areas; everything that wants one flat list (JSON-LD, the terminal, the
// plain-text files) asks for skillList. A plain array still reads as a list.

/** [{ label, items }] in the order the file writes them. */
export const skillGroups = (skills) =>
  (Array.isArray(skills) ? [['', skills]] : Object.entries(skills || {}))
    .filter(([, items]) => items?.length)
    .map(([label, items]) => ({ label, items }));

export const skillList = (skills) => skillGroups(skills).flatMap(({ items }) => items);
