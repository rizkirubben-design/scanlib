export default function OpacLoading() {
  return <main className="container page-shell" aria-busy="true" aria-label="Memuat katalog publik">
    <div className="skeleton loading-heading" /><div className="skeleton loading-panel" />
  </main>;
}
