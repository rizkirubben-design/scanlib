export type UserRole = "admin" | "staff" | "member";
export type StaffRole = Exclude<UserRole, "member">;
export type BookCondition = "baik" | "rusak_ringan" | "rusak_berat";
export type CopyStatus = "tersedia" | "dipinjam" | "hilang";
export type LabelFormat = "qr" | "code128";
export type LabelLayout = "a4_grid" | "thermal_50x30";
export type MetadataSource = "manual" | "slims" | "sibi" | "open_library" | "google_books";

export type AppUser = {
  id: string;
  name: string;
  email: string | null;
  role: UserRole;
};

export type StaffUser = AppUser & { role: StaffRole };

export type UserAccount = {
  id: string;
  name: string;
  role: UserRole;
  isActive: boolean;
};

export type Category = {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
};

export type RackLocation = {
  id: string;
  code: string;
  name: string | null;
  is_active: boolean;
};

export type BookLookup = {
  kind: "book";
  source: "local" | MetadataSource;
  metadataSource?: MetadataSource; // Original provider of an existing local title.
  localBookId: string | null;
  categoryId: string | null;
  isbn13: string | null;
  title: string;
  authors: string[];
  publisher: string | null;
  publishYear: number | null;
  coverUrl: string | null;
};

export type TitleCatalogId = "primary" | `fallback-${string}` | "sibi-nonteks" | "sibi-sd";

export function isTitleCatalogId(value: string): value is TitleCatalogId {
  return value === "primary" || value === "sibi-nonteks" || value === "sibi-sd" || /^fallback-[a-f0-9]{16}$/.test(value);
}

export type TitleCatalogOption = { id: TitleCatalogId; label: string };

export type TitleSearchPage = {
  items: BookLookup[];
  page: number;
  hasNext: boolean;
  catalog: TitleCatalogOption;
};

export type TitleSearchResult = TitleSearchPage & { catalogs: TitleCatalogOption[] };

export type CopyLookup = {
  kind: "copy";
  source: "local";
  copyId: string;
  bookId: string;
  copyCode: string;
  title: string;
  rackCode: string;
  condition: BookCondition;
  status: CopyStatus;
};

export type LookupResult = BookLookup | CopyLookup;

export type CatalogBook = {
  bookId: string;
  title: string;
  author: string | null;
  isbn13: string | null;
  categoryCode: string;
  categoryName: string;
  coverUrl: string | null;
  totalCopies: number;
  availableCopies: number;
  unprintedCopies: number;
  totalCount: number;
};

export type BookCopy = {
  id: string;
  copyCode: string;
  rackId: string;
  rackCode: string;
  condition: BookCondition;
  status: CopyStatus;
  hasLoanHistory: boolean;
  isLabelPrinted: boolean;
  labelPrintCount: number;
  createdAt: string;
};

export type BookDetail = {
  id: string;
  isbn13: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  publishYear: number | null;
  coverUrl: string | null;
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  isManualEntry: boolean;
  metadataSource: MetadataSource;
  createdAt: string;
  copies: BookCopy[];
};

export type LabelQueueItem = {
  copyId: string;
  copyCode: string;
  title: string;
  author: string | null;
  rackCode: string;
  isLabelPrinted: boolean;
  printCount: number;
};

export type LibrarySettings = {
  libraryName: string;
  labelPrefix: string;
  codeUsesCategory: boolean;
  defaultLabelFormat: LabelFormat;
  defaultLabelLayout: LabelLayout;
  defaultLoanDays: number;
  maxBooksPerBorrower: number;
  timezone: string;
};
