// useDraft — keeps an unsent message for as long as the tab lives, the way a
// mail client saves drafts, so a reload or a wander round the site loses nothing.
import { useEffect, useRef, useState } from 'react';

const KEY = 'contact-draft';
const EMPTY = { from: '', subject: '', body: '' };
const SAVE_AFTER_MS = 600;

const isEmpty = (draft) => !Object.values(draft).some((value) => value.trim());

function stored() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(KEY));
    return Object.fromEntries(
      Object.keys(EMPTY).map((key) => [key, typeof draft?.[key] === 'string' ? draft[key] : '']),
    );
  } catch {
    return EMPTY;
  }
}

function store(draft) {
  try {
    if (isEmpty(draft)) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** `[draft, change(fields), saved]`: `saved` once what is typed has been kept. */
export function useDraft() {
  const [draft, setDraft] = useState(EMPTY);
  const [saved, setSaved] = useState(false);
  const touched = useRef(false);

  // After the first render, which has to match the prerendered empty form.
  useEffect(() => {
    const found = stored();
    if (isEmpty(found)) return;
    setDraft(found);
    setSaved(true);
  }, []);

  useEffect(() => {
    if (!touched.current) return undefined;
    const timer = setTimeout(() => setSaved(store(draft) && !isEmpty(draft)), SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  const change = (fields) => {
    touched.current = true;
    setSaved(false);
    setDraft((current) => ({ ...current, ...fields }));
  };
  return [draft, change, saved];
}
