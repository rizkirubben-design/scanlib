export default function LabelsLoading() {
  return (
    <div className="container page-shell" aria-busy="true" aria-label="Memuat antrean label">
      <div className="skeleton loading-heading" />
      <div className="loading-labels">
        <div className="skeleton" />
        <div className="loading-rows">
          {Array.from({ length: 5 }, (_, index) => <div className="skeleton" key={index} />)}
        </div>
      </div>
    </div>
  );
}
