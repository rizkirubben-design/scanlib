export type LoanStatus = "aktif" | "selesai" | "terlambat";
export type LoanFilter = "aktif" | "terlambat" | "selesai" | "semua";

export type LoanRecord = {
  id: string;
  copy_id: string;
  book_id: string;
  copy_code: string;
  title: string;
  borrower_name: string;
  borrower_contact: string;
  borrowed_at: string;
  due_date: string;
  returned_at: string | null;
  status: LoanStatus;
};

export type PublicCatalogBook = {
  book_id: string;
  title: string;
  author: string | null;
  isbn_13: string | null;
  publisher: string | null;
  publish_year: number | null;
  category_code: string;
  category_name: string;
  total_copies: number;
  available_copies: number;
  rack_codes: string[];
};

export function formatLoanDate(value: string, timezone: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(value));
}

export function getLoanStatus(
  loan: Pick<LoanRecord, "due_date" | "returned_at">,
  now = new Date(),
): LoanStatus {
  if (loan.returned_at) return "selesai";
  return new Date(loan.due_date).getTime() < now.getTime() ? "terlambat" : "aktif";
}
