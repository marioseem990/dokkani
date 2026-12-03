// Brand assets in one place.
// To swap the logo: drop the new file in web/public/ and change LOGO_SRC here
// (or overwrite /logo.svg). Nothing else in the app needs to change.
export const LOGO_SRC = '/logo.svg';
export const BRAND_NAME = 'دكاني';
export const BRAND_TAGLINE = 'متجرك في لينك واحد';

export function Logo({ size = 34, withName = true, light = false }) {
  return (
    <span className="logo" style={light ? { color: '#fff' } : undefined}>
      <img
        src={LOGO_SRC}
        alt={BRAND_NAME}
        width={size}
        height={size}
        style={{ width: size, height: size, borderRadius: size * 0.28, display: 'block' }}
      />
      {withName ? <b style={{ fontSize: size * 0.56, letterSpacing: '-0.01em' }}>{BRAND_NAME}</b> : null}
    </span>
  );
}
