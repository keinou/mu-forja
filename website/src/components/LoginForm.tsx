"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

export function LoginForm({ compact = false, redirectTo = "/account" }: { compact?: boolean; redirectTo?: string }) {
  const [loginName, setLoginName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ loginName, password }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (res.ok && data.ok) {
        window.location.href = redirectTo;
        return;
      }
      setError(data.message ?? "Não foi possível entrar.");
    } catch {
      setError("Falha de conexão com o site.");
    } finally {
      setBusy(false);
    }
  }

  const idp = compact ? "side" : "login";
  return (
    <form onSubmit={onSubmit} className={compact ? "login-form compact" : "login-form"} noValidate>
      {error ? <div className="alert bad" role="alert">{error}</div> : null}
      <div className="field">
        <label htmlFor={idp + "-user"}>Login</label>
        <input id={idp + "-user"} name="loginName" value={loginName} onChange={(e) => setLoginName(e.target.value)} maxLength={10} autoComplete="username" placeholder="seu_login" />
      </div>
      <div className="field">
        <label htmlFor={idp + "-pass"}>Senha</label>
        <input id={idp + "-pass"} name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={20} autoComplete="current-password" placeholder="••••••••" />
      </div>
      <button className="btn btn-gold" type="submit" disabled={busy} style={{ width: "100%" }}>
        {busy ? "Entrando..." : "Entrar"}
      </button>
      <div className="login-links">
        <Link href="/register">Criar conta grátis</Link>
        {!compact ? <Link href="/">Voltar ao início</Link> : null}
      </div>
    </form>
  );
}
