export default function DashboardLoading() {
  return (
    <div className="container page-shell" aria-busy="true" aria-label="Memuat ringkasan">
      <div className="skeleton loading-heading" />
      <div className="loading-metrics">
        {Array.from({ length: 5 }, (_, index) => (
          <div className="skeleton" key={index} />
        ))}
      </div>
      <div className="skeleton loading-panel" />
    </div>
  );
}
