/**
 * Applies a business's colours to the whole page by setting the CSS variables the design
 * tokens read. Called once when the booking site or dashboard learns which business it is.
 */
export const applyBrand = (branding: { primaryColor: string; accentColor: string }): void => {
  const root = document.documentElement;
  root.style.setProperty('--brand', branding.primaryColor);
  root.style.setProperty('--brand-accent', branding.accentColor);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', branding.primaryColor);
};
