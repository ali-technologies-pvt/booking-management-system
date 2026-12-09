/**
 * Applies a business's colours to the whole page by setting the CSS variables the design
 * tokens read. Called once when the booking site or dashboard learns which business it is.
 */
/** White text on dark colours, ink on light ones (WCAG relative luminance). */
const readableOn = (hex: string): string => {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  if (Number.isNaN(n)) return '#ffffff';
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Contrast against white vs against ink (#1b1a1f, luminance about 0.011).
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.061 ? '#ffffff' : '#1b1a1f';
};

export const applyBrand = (branding: { primaryColor: string; accentColor: string }): void => {
  const root = document.documentElement;
  root.style.setProperty('--brand', branding.primaryColor);
  root.style.setProperty('--brand-accent', branding.accentColor);
  root.style.setProperty('--on-brand', readableOn(branding.primaryColor));
  root.style.setProperty('--on-accent', readableOn(branding.accentColor));
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', branding.primaryColor);
};
