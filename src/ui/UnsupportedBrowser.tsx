export function UnsupportedBrowser() {
  return (
    <aside className="risk-notice browser-notice" aria-label="Browser support">
      <span className="notice-icon" aria-hidden="true">
        !
      </span>
      <p>
        <strong>This site cannot change your keyboard in this browser</strong>
        <span>
          It needs WebHID, which this browser does not provide. You can look around, but connecting
          and sending settings will not work. Open this page in Chrome or Edge on a computer.
          Phones, Safari and Firefox are not supported.
        </span>
      </p>
    </aside>
  );
}
