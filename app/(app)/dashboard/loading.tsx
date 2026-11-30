export default function DashboardLoading() {
  return (
    <div className="container page-shell" aria-busy="true" aria-label="Memuat ringkasan">
      <div className="skeleton loading-heading" />
      <div className="inventory-kpis loading-metrics">
        {Array.from({ length: 4 }, (_, index) => (
          <div className="skeleton" key={index} />
        ))}
      </div>
      <div className="skeleton loading-panel" />
    </div>
  );
}
