import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserAccessManager } from "@/features/settings/user-access-manager";
import { createAccountAction, updateUserAccessAction, type AccountActionResult } from "@/app/actions/accounts";

vi.mock("@/app/actions/accounts", () => ({ createAccountAction: vi.fn(), updateUserAccessAction: vi.fn() }));
const accounts = [
  { id: "40000000-0000-4000-8000-000000000001", name: "Admin Utama", role: "admin" as const, isActive: true },
  { id: "40000000-0000-4000-8000-000000000002", name: "Anggota Satu", role: "member" as const, isActive: true },
];

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

function renderManager(accountCreationDisabledReason: string | null = null) {
  render(<UserAccessManager accounts={accounts} currentUserId={accounts[0].id} accountCreationDisabledReason={accountCreationDisabledReason} />);
  return screen.getByRole<HTMLFormElement>("form", { name: "Tambah akun" });
}

function fillAccount(form: HTMLFormElement) {
  const fields = within(form);
  fireEvent.change(fields.getByLabelText("Nama lengkap"), { target: { value: "Anggota Baru" } });
  fireEvent.change(fields.getByLabelText("Email akun"), { target: { value: "baru@example.com" } });
  fireEvent.change(fields.getByLabelText("Kata sandi awal", { exact: true }), { target: { value: "local-pass123" } });
  fireEvent.change(fields.getByLabelText("Ulangi kata sandi awal"), { target: { value: "local-pass123" } });
}

describe("admin user access manager", () => {
  it("submits new account credentials, disables duplicate submissions and clears fields on success", async () => {
    let finish!: (result: AccountActionResult) => void;
    vi.mocked(createAccountAction).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const form = renderManager();
    const fields = within(form);
    fillAccount(form);
    fireEvent.submit(form);

    expect(Object.fromEntries(vi.mocked(createAccountAction).mock.calls[0][0])).toEqual({
      fullName: "Anggota Baru", email: "baru@example.com", password: "local-pass123", confirmation: "local-pass123",
    });
    expect(fields.getByRole("button", { name: "Menambahkan" })).toBeDisabled();
    fireEvent.submit(form);
    expect(createAccountAction).toHaveBeenCalledTimes(1);
    await act(async () => finish({ ok: true }));
    expect(fields.getByRole("status")).toHaveTextContent("Akun ditambahkan sebagai Anggota.");
    expect(fields.getByLabelText("Nama lengkap")).toHaveValue("");
    expect(fields.getByLabelText("Email akun")).toHaveValue("");
    expect(fields.getByLabelText("Kata sandi awal", { exact: true })).toHaveValue("");
    expect(fields.getByLabelText("Ulangi kata sandi awal")).toHaveValue("");
  });

  it("keeps entered values so an admin can correct a failed submission", async () => {
    vi.mocked(createAccountAction).mockResolvedValue({ ok: false, message: "Email ini sudah terdaftar." });
    const form = renderManager();
    fillAccount(form);
    fireEvent.submit(form);
    await waitFor(() => expect(within(form).getByRole("status")).toHaveTextContent("Email ini sudah terdaftar."));
    expect(within(form).getByLabelText("Email akun")).toHaveValue("baru@example.com");
    await waitFor(() => expect(within(form).getByRole("button", { name: "Tambah akun" })).toBeEnabled());
  });

  it("explains disabled creation without blocking access management", () => {
    const form = renderManager("Penambahan akun belum dikonfigurasi.");
    expect(within(form).getByRole("status")).toHaveTextContent("Penambahan akun belum dikonfigurasi.");
    expect(within(form).getByRole("button", { name: "Tambah akun" })).toBeDisabled();
    expect(screen.getByLabelText("Peran untuk Anggota Satu")).toBeEnabled();
    fireEvent.submit(form);
    expect(createAccountAction).not.toHaveBeenCalled();
  });
  it("explains three roles, disables self-lockout and submits explicit role/status", async () => {
    vi.mocked(updateUserAccessAction).mockResolvedValue({ ok: true });
    renderManager();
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
    renderManager();
    fireEvent.submit(screen.getByLabelText("Peran untuk Anggota Satu").closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Akses ditolak.");
    expect(screen.queryByText("Akses akun tersimpan.")).not.toBeInTheDocument();
  });
});
