/** Simple line glyphs for apps lucide does not ship. They follow currentColor like lucide icons. */
export const InstagramGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const WhatsAppGlyph = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.4z" />
    <path
      d="M9 8.6c0 3 2.4 5.9 5.6 6.4.6.1 1.2-.3 1.4-.9l.2-.6-2-.9-.8.8c-1-.4-2-1.4-2.4-2.4l.8-.8-.9-2-.6.2c-.6.2-1 .7-1 1.3z"
      fill="currentColor"
      stroke="none"
    />
  </svg>
);
