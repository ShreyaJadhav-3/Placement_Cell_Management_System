import { useState } from 'react';
import { colorFor, initials } from '../lib/format';

// Shows the company's site icon (from its website domain); falls back to initials.
const domainOf = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
};

export default function CompanyLogo({ name, website, size = 36 }) {
  const [failed, setFailed] = useState(false);
  const domain = website && domainOf(website);
  const box = { width: size, height: size, borderRadius: size * 0.24, flex: 'none' };
  if (!domain || failed) {
    return (
      <span className="company-logo fallback" style={{ ...box, background: colorFor(name), fontSize: size * 0.36 }} aria-hidden="true">
        {initials(name)}
      </span>
    );
  }
  return (
    <span className="company-logo" style={box}>
      <img src={`https://www.google.com/s2/favicons?domain=${domain}&sz=128`} alt={`${name} logo`}
        width={size * 0.62} height={size * 0.62} loading="lazy" onError={() => setFailed(true)} />
    </span>
  );
}
