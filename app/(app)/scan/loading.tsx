export default function ScanLoading() {
  return (
    <div className="container page-shell" aria-busy="true" aria-label="Menyiapkan pemindai">
      <div className="skeleton loading-heading" />
      <div className="loading-labels">
        <div className="skeleton" />
        <div className="skeleton" />
      </div>
    </div>
  );
}
