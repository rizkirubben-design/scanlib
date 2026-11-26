export default function CatalogLoading() {
  return (
    <div className="container page-shell" aria-busy="true" aria-label="Memuat katalog">
      <div className="skeleton loading-heading" />
      <div className="skeleton loading-filters" />
      <div className="loading-rows">
        {Array.from({ length: 5 }, (_, index) => (
          <div className="skeleton" key={index} />
        ))}
      </div>
    </div>
  );
}
