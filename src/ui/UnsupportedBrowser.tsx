export function UnsupportedBrowser() {
  return (
    <aside className="risk-notice" aria-label="Browser support">
      <span className="notice-icon" aria-hidden="true">
        !
      </span>
      <p>
        <strong>You can look around, but not connect a keyboard here</strong>
        <span>To change your keyboard, open this page in Chrome or Edge on a computer.</span>
      </p>
    </aside>
  );
}
