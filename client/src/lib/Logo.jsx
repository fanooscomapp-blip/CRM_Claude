// The TalentLink CRM mark: a conversation bubble holding a stage arrow and a dot — a customer's message
// becoming a deal that moves. `onDark` lightens the bubble and wordmark for the dark sidebar and hero.
export function LogoMark({ size = 32, onDark = false }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path d="M20 8h24a14 14 0 0 1 14 14v12a14 14 0 0 1-14 14H28l-11 9a2 2 0 0 1-3.2-1.9L15 46.6A14 14 0 0 1 6 34V22A14 14 0 0 1 20 8z" fill={onDark ? '#2FB3A6' : '#1F8A84'} />
      <path d="M22 20l9 8-9 8" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="43" cy="28" r="4.5" fill="#F2A63B" />
    </svg>
  );
}

export default function Logo({ size = 32, onDark = false }) {
  return (
    <span className={`logo${onDark ? ' on-dark' : ''}`} dir="ltr">
      <LogoMark size={size} onDark={onDark} />
      <span className="logo-word" style={{ fontSize: Math.round(size * 0.6) }}>TalentLink <span>CRM</span></span>
    </span>
  );
}
