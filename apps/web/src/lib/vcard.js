// vcard.js — the site's owner as a .vcf contact, built from content/.

// Text values escape these characters (RFC 6350, 3.4).
const escape = (value) =>
  String(value)
    .replace(/[\\,;]/g, '\\$&')
    .replace(/\r?\n/g, '\\n');

const capitalize = (value) => value.replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase());

/** A vCard 3.0, the version every phone and mail app still imports. */
export function buildVCard({ profile = {}, links = {}, services = [], site }) {
  const name = capitalize(profile.name || profile.handle || '');
  const [first, ...rest] = name.split(' ');
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escape(rest.join(' '))};${escape(first)};;;`,
    `FN:${escape(name)}`,
    profile.handle && `NICKNAME:${escape(profile.handle)}`,
    profile.title && `TITLE:${escape(profile.title)}`,
    links.email?.address && `EMAIL;TYPE=INTERNET:${links.email.address}`,
    site && `URL:${site}`,
    ...services
      .filter((service) => /^https?:/.test(service.url))
      .map(
        (service) => `X-SOCIALPROFILE;TYPE=${service.slug};X-USER=${service.handle}:${service.url}`,
      ),
    'END:VCARD',
  ];
  return `${lines.filter(Boolean).join('\r\n')}\r\n`;
}

/** Hand the visitor the card as a file. */
export function downloadVCard(card, filename) {
  const url = URL.createObjectURL(new Blob([card], { type: 'text/vcard' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
