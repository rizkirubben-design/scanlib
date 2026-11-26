import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserAccessManager } from "@/features/settings/user-access-manager";
import { updateUserAccessAction } from "@/app/actions/accounts";

vi.mock("@/app/actions/accounts", () => ({ updateUserAccessAction: vi.fn() }));
const accounts = [
  { id: "40000000-0000-4000-8000-000000000001", name: "Admin Utama", role: "admin" as const, isActive: true },
  { id: "40000000-0000-4000-8000-000000000002", name: "Anggota Satu", role: "member" as const, isActive: true },
];

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("admin user access manager", () => {
  it("explains three roles, disables self-lockout and submits explicit role/status", async () => {
    vi.mocked(updateUserAccessAction).mockResolvedValue({ ok: true });
    render(<UserAccessManager accounts={accounts} currentUserId={accounts[0].id} />);
    expect(screen.getByLabelText("Peran untuk Admin Utama")).toBeDisabled();
    expect(screen.getByLabelText("Akun aktif untuk Admin Utama")).toBeDisabled();
    const role = screen.getByLabelText("Peran untuk Anggota Satu");
    expect(role.querySelectorAll("option")).toHaveLength(3);
    fireEvent.change(role, { target: { value: "staff" } });
    fireEvent.click(screen.getByLabelText("Akun aktif untuk Anggota Satu"));
    fireEvent.submit(role.closest("form")!);
    await waitFor(() => expect(updateUserAccessAction).toHaveBeenCalledWith({ userId: accounts[1].id, role: "staff", isActive: false }));
    expect(await screen.findByText("Akses akun tersimpan.")).toBeVisible();
  });

  it("shows failed updates and does not claim success", async () => {
    vi.mocked(updateUserAccessAction).mockResolvedValue({ ok: false, message: "Akses ditolak." });
    render(<UserAccessManager accounts={accounts} currentUserId={accounts[0].id} />);
    fireEvent.submit(screen.getByLabelText("Peran untuk Anggota Satu").closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Akses ditolak.");
    expect(screen.queryByText("Akses akun tersimpan.")).not.toBeInTheDocument();
  });
});
