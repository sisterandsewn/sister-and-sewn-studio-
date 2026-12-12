// The Sister & Sewn wordmark as it reads on sisterandsewn.com, with Studio set beneath it in place of the site's line.
export default function Wordmark({ size = '' }) {
  return (
    <span className={`wordmark ${size}`}>
      <span className="wordmark-name">Sister &amp; Sewn</span>
      <span className="wordmark-line" aria-hidden="true"><i />Studio<i /></span>
    </span>
  )
}
