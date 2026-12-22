// A member's photo, or the first letter of her name. Only photos uploaded to LiDress are shown:
// the picture that comes with a Google account was never chosen for the public profile.
export const ownPhoto = (url) => (url && url.includes('/listing-images/') ? url : '');

export default function Avatar({ name, url, lg }) {
  const src = ownPhoto(url);
  return (
    <span className={`avatar${lg ? ' lg' : ''}`} aria-hidden="true">
      {src ? <img src={src} alt="" /> : (name || '?').slice(0, 1)}
    </span>
  );
}
