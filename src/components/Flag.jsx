// Small flags for the language menu: Israel, the United States and France, by language code.
// Drawn here (not emoji) because Windows doesn't show flag emoji. Decorative: the language name is always next to them.
const STRIPE = 16 / 13;
const FLAGS = {
  he: (
    <>
      <path fill="#fff" d="M0 0h22v16H0z" />
      <path fill="#0038b8" d="M0 1.5h22V4H0zM0 12h22v2.5H0z" />
      <path fill="none" stroke="#0038b8" strokeWidth=".7" d="M11 5l2.6 4.5H8.4zM11 11L8.4 6.5h5.2z" />
    </>
  ),
  en: (
    <>
      <path fill="#fff" d="M0 0h22v16H0z" />
      {[0, 2, 4, 6, 8, 10, 12].map((i) => <rect key={i} fill="#b22234" y={i * STRIPE} width="22" height={STRIPE} />)}
      <rect fill="#2a2f6c" width="10" height={7 * STRIPE} />
      {[1.6, 4.3, 7].map((y) => [1.6, 3.9, 6.2, 8.5].map((x) => <circle key={`${x}-${y}`} fill="#fff" cx={x} cy={y} r=".6" />))}
    </>
  ),
  fr: (
    <>
      <path fill="#fff" d="M0 0h22v16H0z" />
      <path fill="#002654" d="M0 0h7.34v16H0z" />
      <path fill="#ce1126" d="M14.66 0H22v16h-7.34z" />
    </>
  ),
};

export default function Flag({ code }) {
  return <svg className="flag" viewBox="0 0 22 16" width="22" height="16" aria-hidden="true" focusable="false">{FLAGS[code]}</svg>;
}
