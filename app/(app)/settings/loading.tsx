export default function SettingsLoading() {
  return (
    <div className="container page-shell" aria-busy="true" aria-label="Memuat pengaturan">
      <div className="skeleton loading-heading" />
      <div className="skeleton loading-settings" />
    </div>
  );
}
