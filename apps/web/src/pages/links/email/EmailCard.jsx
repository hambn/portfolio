import './EmailCard.css';
import React, { useCallback, useId, useRef, useState } from 'react';
import { apiUrl } from '../../../lib/api.js';
import { useCollapsed } from '../../../hooks/useCollapsed.js';
import { CardBody, CardHeader } from '../CardFrame.jsx';
import { collapsedKey } from '../cardJump.js';
import { useDraft } from './useDraft.js';

// Mirrors the API's own structural check closely enough to catch a typo before
// a request is spent; the API stays the authority.
const LOOKS_LIKE_EMAIL = /^[^\s@,;<>]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const isAddress = (text) => LOOKS_LIKE_EMAIL.test(text.trim());
const MIN_MESSAGE = 10;
const longEnough = (text) => text.trim().length >= MIN_MESSAGE;

const MESSAGES = {
  missing_from: 'Add your email address so I can reply.',
  invalid_from: 'That’s not a full email address, like name@example.com.',
  undeliverable_from: 'That domain can’t receive mail, so I’d have no way to reply.',
  message_too_short: 'Add a little more to your message.',
  invalid_token: 'This form expired. Reload the page and send again.',
  duplicate_message: 'That message just went through — no need to send it twice.',
  ip_rate_limited: 'You’ve sent a few already. Try again later, or use your mail app.',
  mail_paused: 'The form is at its daily limit. Please use your mail app instead.',
  contact_not_configured: 'The form is offline right now — use your mail app instead.',
};
// The answers that are about one field, and which one. They are shown under it.
const FIELD_OF = {
  missing_from: 'from',
  invalid_from: 'from',
  undeliverable_from: 'from',
  message_too_short: 'message',
};
const FALLBACK = 'Couldn’t send that. Please use your mail app instead.';
// A little over the API's 3-second minimum, and a little under its 30-minute
// maximum, to absorb transit time.
const TOKEN_MIN_AGE_MS = 3500;
const TOKEN_MAX_AGE_MS = 29 * 60 * 1000;

// Gmail's M in its own five colours.
const GMAIL_LOGO = (
  <svg viewBox="52 42 88 66" aria-hidden="true" className="em-logo">
    <path fill="#4285f4" d="M58 108h14V74L52 59v43c0 3.32 2.69 6 6 6" />
    <path fill="#34a853" d="M120 108h14c3.32 0 6-2.69 6-6V59l-20 15" />
    <path fill="#fbbc04" d="M120 48v26l20-15v-8c0-7.42-8.47-11.65-14.4-7.2" />
    <path fill="#ea4335" d="M72 74V48l24 18 24-18v26L96 92" />
    <path fill="#c5221f" d="M52 51v8l20 15V48l-5.6-4.2c-5.94-4.45-14.4-.22-14.4 7.2" />
  </svg>
);

export const EmailCard = React.memo(function EmailCard({ address }) {
  const fromId = useId();
  const subjectId = useId();
  const to = address; // Links.jsx only mounts this card when config.email exists
  const [{ from, subject, body }, change, saved] = useDraft();
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState(null); // { kind: 'error' | 'sent', text }
  const [problems, setProblems] = useState({}); // field -> a key of FIELD_OF
  const fromRef = useRef(null);
  const messageRef = useRef(null);
  const [sending, setSending] = useState(false);
  const [collapsed] = useCollapsed(collapsedKey('email'));
  const token = useRef(null);

  const minting = useRef(null);

  // One token per open form. It is minted server-side and single-use, which is
  // what keeps a script from POSTing this endpoint directly.
  const mint = useCallback(() => {
    minting.current ??= (async () => {
      try {
        const response = await fetch(apiUrl('/contact'), {
          headers: { Accept: 'application/json' },
        });
        const data = await response.json();
        token.current = data.token ? { value: data.token, at: Date.now() } : null;
      } catch {
        token.current = null;
      } finally {
        minting.current = null;
      }
    })();
    return minting.current;
  }, []);

  // The API accepts a token between 3 seconds and 30 minutes after minting.
  // An old one is replaced and a new one waited out, so a slow writer or a
  // quick resend never sees a spurious "expired" error.
  const freshToken = async () => {
    if (!token.current || Date.now() - token.current.at > TOKEN_MAX_AGE_MS) await mint();
    if (!token.current) return '';
    const wait = TOKEN_MIN_AGE_MS - (Date.now() - token.current.at);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    return token.current.value;
  };
  // Most visitors never write here, so the token is asked for when one starts
  // to (the first focus or touch inside the form), not when the page opens.
  const prepare = () => {
    if (!token.current) void mint();
  };

  // What is already written goes along to the visitor's own mail app.
  const fields = [
    ['subject', subject.trim()],
    ['body', body.trim()],
  ].filter(([, value]) => value);
  const query = fields.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  const mailto = `mailto:${to}${query && `?${query}`}`;

  const mark = (field, error) => setProblems((now) => ({ ...now, [field]: error }));
  // Says what is wrong under each field it is about, and goes to the first.
  const refuse = (errors) => {
    setStatus(null);
    setProblems(Object.fromEntries(errors.map((error) => [FIELD_OF[error], error])));
    (FIELD_OF[errors[0]] === 'from' ? fromRef : messageRef).current?.focus();
  };
  // Leaving a field half-written says so there and then. On the way to a button
  // it waits: Send checks for itself, and the row growing under the pointer
  // would move the button away from the click.
  const leaving = (check) => (e) => {
    if (!e.relatedTarget?.closest('.em-actions')) check();
  };
  const checkFrom = leaving(() => {
    if (from.trim() && !isAddress(from)) mark('from', 'invalid_from');
  });
  const checkMessage = leaving(() => {
    if (body.trim() && !longEnough(body)) mark('message', 'message_too_short');
  });
  // `text` is under the field, with the id that ties the two together.
  const problemAt = (field) => {
    if (!problems[field]) return null;
    const id = `${fromId}-${field}-problem`;
    return {
      props: { 'aria-invalid': true, 'aria-describedby': id },
      text: (
        <p id={id} role="alert" className="em-problem">
          {MESSAGES[problems[field]]}
        </p>
      ),
    };
  };
  const fromProblem = problemAt('from');
  const messageProblem = problemAt('message');

  const send = async (e) => {
    e.preventDefault();
    if (sending) return;
    const wrong = [
      !from.trim() ? 'missing_from' : !isAddress(from) && 'invalid_from',
      !longEnough(body) && 'message_too_short',
    ].filter(Boolean);
    if (wrong.length) return refuse(wrong);
    setSending(true);
    setStatus(null);
    setProblems({});
    const submit = async () => {
      const form = await freshToken();
      const response = await fetch(apiUrl('/contact'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: from.trim(),
          subject: subject.trim(),
          message: body,
          token: form,
          website: honeypot,
        }),
      });
      // A token is never reused, whether or not the message went through.
      token.current = null;
      return [response, await response.json().catch(() => ({}))];
    };
    try {
      let [response, data] = await submit();
      // A token refused anyway (clock skew, or open in two tabs) gets one
      // silent retry with a new one.
      if (data.error === 'invalid_token') [response, data] = await submit();
      if (response.ok && data.ok) {
        setStatus({ kind: 'sent', text: 'Sent — I’ll reply to ' + from.trim() + '.' });
        change({ subject: '', body: '' });
      } else {
        if (FIELD_OF[data.error]) refuse([data.error]);
        else setStatus({ kind: 'error', text: MESSAGES[data.error] || FALLBACK });
        void mint();
      }
    } catch {
      setStatus({ kind: 'error', text: FALLBACK });
      void mint();
    } finally {
      setSending(false);
    }
  };

  const initials = (to.split('@')[0] || 'me')[0].toUpperCase();
  return (
    <div className="em-card link-card">
      <CardHeader
        id="email"
        prefix="em"
        label="Email"
        href={`mailto:${to}`}
        copy={to}
        copyTitle="Copy email address"
        logo={GMAIL_LOGO}
      />
      {/* Body — compose window */}
      <CardBody id="email" collapsed={collapsed}>
        <form
          onSubmit={send}
          onFocus={prepare}
          onPointerDown={prepare}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey))
              event.currentTarget.requestSubmit();
          }}
          className="em-form"
          toolname="send_contact_message"
          tooldescription="Send a direct email message to Hamed Ghasempour."
          noValidate
        >
          <div className="em-bar">
            <span>New message</span>
            <span className="em-saved" aria-live="polite">
              {saved && 'Draft saved'}
            </span>
          </div>
          <div className={`em-row em-field-row${fromProblem ? ' is-wrong' : ''}`}>
            <label htmlFor={fromId} className="em-row-label">
              From
            </label>
            <input
              ref={fromRef}
              id={fromId}
              name="from"
              type="email"
              value={from}
              autoComplete="email"
              inputMode="email"
              placeholder="your@email.com"
              toolparamdescription="Sender email address for receiving a reply."
              onChange={(e) => {
                const { value } = e.target;
                change({ from: value });
                // A half-written address stays marked until it is whole.
                const halfway = problems.from === 'invalid_from' && value && !isAddress(value);
                if (fromProblem && !halfway) mark('from', null);
              }}
              onBlur={checkFrom}
              className="em-row-field"
              required
              {...fromProblem?.props}
            />
          </div>
          {fromProblem?.text}
          <div className="em-row">
            <span className="em-row-label">To</span>
            <div className="em-chip">
              <span className="em-chip-av">{initials}</span>
              <span className="em-chip-name">{to}</span>
            </div>
          </div>
          <div className="em-row em-field-row">
            <label htmlFor={subjectId} className="em-row-label">
              Subject
            </label>
            <input
              id={subjectId}
              name="subject"
              type="text"
              value={subject}
              placeholder="What’s on your mind?"
              toolparamdescription="Optional short subject line for the message."
              onChange={(e) => change({ subject: e.target.value })}
              className="em-row-field"
            />
          </div>
          {/* Honeypot: off-screen and skipped by keyboard and assistive tech. */}
          <div className="em-trap" aria-hidden="true">
            <label htmlFor={`${fromId}-website`}>Website</label>
            <input
              id={`${fromId}-website`}
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              toolparamdescription="Anti-spam honeypot field; leave empty."
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>
          <div className={`em-field-row em-message${messageProblem ? ' is-wrong' : ''}`}>
            <textarea
              ref={messageRef}
              name="message"
              value={body}
              placeholder="Write your message…"
              aria-label="Message"
              toolparamdescription="Body text of the message to send (at least 10 characters)."
              rows={5}
              maxLength={5000}
              required
              onChange={(e) => {
                change({ body: e.target.value });
                if (messageProblem && longEnough(e.target.value)) mark('message', null);
              }}
              onBlur={checkMessage}
              className="em-row-field em-body-field"
              {...messageProblem?.props}
            />
          </div>
          {messageProblem?.text}
          <div className="em-actions">
            <button type="submit" disabled={sending} className="em-send" title="Send (Ctrl+Enter)">
              {sending ? 'Sending…' : 'Send'}
            </button>
            <a href={mailto} className="em-mailto">
              or open in your mail app
            </a>
            <button
              type="button"
              className="em-discard"
              title="Discard draft"
              aria-label="Discard draft"
              disabled={sending || !(from || subject || body)}
              onClick={() => {
                change({ from: '', subject: '', body: '' });
                setStatus(null);
                setProblems({});
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M7 21a2 2 0 0 1-2-2V6H4V4h5V3h6v1h5v2h-1v13a2 2 0 0 1-2 2zM17 6H7v13h10zM9 17h2V8H9zm4 0h2V8h-2z" />
              </svg>
            </button>
          </div>
          {status && (
            <p role="status" className={`em-snack${status.kind === 'error' ? ' is-error' : ''}`}>
              {status.text}
            </p>
          )}
        </form>
      </CardBody>
    </div>
  );
});
