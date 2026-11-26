"use client";

import { useState, useTransition } from "react";
import { updateUserAccessAction } from "@/app/actions/accounts";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, USER_ROLES, isUserRole } from "@/lib/permissions";
import type { UserAccount } from "@/lib/domain";

function AccountAccessForm({ account, currentUserId }: { account: UserAccount; currentUserId: string }) {
  const [role, setRole] = useState(account.role);
  const [isActive, setIsActive] = useState(account.isActive);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const isSelf = account.id === currentUserId;
  const roleId = `account-role-${account.id}`;
  const activeId = `account-active-${account.id}`;

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    startTransition(async () => {
      try {
        const result = await updateUserAccessAction({ userId: account.id, role, isActive });
        setFailed(!result.ok);
        setMessage(result.ok ? "Akses akun tersimpan." : result.message);
      } catch {
        setFailed(true);
        setMessage("Akses akun belum dapat disimpan. Muat ulang dan coba kembali.");
      }
    });
  }

  return (
    <form className="account-access-form" onSubmit={save} aria-label={`Akses ${account.name}`}>
      <div className="account-access-form__name">
        <strong>{account.name}{isSelf ? " (Anda)" : ""}</strong>
        <span className="muted">{ROLE_LABELS[account.role]} · {account.isActive ? "Aktif" : "Nonaktif"}</span>
      </div>
      <div className="field">
        <label htmlFor={roleId}>Peran untuk {account.name}</label>
        <select id={roleId} value={role} disabled={isSelf || pending} onChange={(event) => {
          if (isUserRole(event.target.value)) setRole(event.target.value);
        }}>
          {USER_ROLES.map((value) => <option key={value} value={value}>{ROLE_LABELS[value]}</option>)}
        </select>
      </div>
      <div className="field checkbox-field">
        <label htmlFor={activeId}>
          <input id={activeId} type="checkbox" checked={isActive} disabled={isSelf || pending} onChange={(event) => setIsActive(event.target.checked)} />
          Akun aktif untuk {account.name}
        </label>
      </div>
      <button className="button" type="submit" disabled={isSelf || pending} aria-busy={pending}>
        {pending ? "Menyimpan" : "Simpan akses"}
      </button>
      <p className={failed ? "form-error account-access-form__message" : "field__help account-access-form__message"} role={failed ? "alert" : "status"}>
        {message || (isSelf ? "Peran dan status akun sendiri tidak dapat diturunkan." : "")}
      </p>
    </form>
  );
}

export function UserAccessManager({ accounts, currentUserId }: { accounts: UserAccount[]; currentUserId: string }) {
  return (
    <section className="reference-section" aria-labelledby="user-access-title">
      <div className="reference-section__heading">
        <div>
          <h2 id="user-access-title">Akun dan peran</h2>
          <p>Undang akun melalui Supabase Auth. Akun baru menjadi anggota; hanya admin yang dapat memberikan akses petugas.</p>
        </div>
      </div>
      <dl className="role-descriptions">
        {USER_ROLES.map((role) => <div key={role}><dt>{ROLE_LABELS[role]}</dt><dd>{ROLE_DESCRIPTIONS[role]}</dd></div>)}
      </dl>
      {accounts.length === 0 ? (
        <p className="inline-notice">Belum ada akun yang dapat dikelola. Hubungkan Supabase dan undang pengguna terlebih dahulu.</p>
      ) : accounts.map((account) => (
        <AccountAccessForm key={`${account.id}:${account.role}:${account.isActive}`} account={account} currentUserId={currentUserId} />
      ))}
    </section>
  );
}
