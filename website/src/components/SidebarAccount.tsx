"use client";

import Link from "next/link";
import { useAuth } from "./AuthProvider";
import { LoginForm } from "./LoginForm";
import { JewelBankChips } from "./JewelBankChips";

export function SidebarAccount() {
  const { loading, account, logout } = useAuth();
  return (
    <div className="side-panel panel panel-ornate" id="login-panel">
      <div className="side-head">
        <h3>{account ? "Minha Conta" : "Login Rápido"}</h3>
      </div>
      {loading ? (
        <div className="side-loading">Carregando...</div>
      ) : account ? (
        <div className="side-account">
          <div className="side-user">
            <span className="side-avatar">{account.loginName.slice(0, 2).toUpperCase()}</span>
            <div>
              <strong>{account.loginName}</strong>
              <span className={"vip-badge vip-" + account.vipTier}>VIP {account.vipTierName}</span>
            </div>
          </div>
          <div className="side-meta">
            <span>Personagens <b>{account.characters.length}</b></span>
            <span>Entregas pendentes <b>{account.pendingDeliveries}</b></span>
          </div>
          <div className="side-sub">Banco de Joias</div>
          <JewelBankChips bank={account.jewelBank} compact />
          <div className="side-actions">
            <Link href="/account" className="btn btn-gold btn-sm">Painel da Conta</Link>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void logout()}>Sair</button>
          </div>
        </div>
      ) : (
        <>
          <LoginForm compact redirectTo="/account" />
        </>
      )}
    </div>
  );
}
