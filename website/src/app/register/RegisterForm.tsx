"use client";

import { useState, type FormEvent } from "react";
import { WebClientLink } from "@/components/WebClientLink";

type Errors = Partial<Record<"login" | "email" | "password" | "confirm", string>>;

export function RegisterForm() {
  const [form, setForm] = useState({ login: "", email: "", password: "", confirm: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState<string | null>(null);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    setErrors({});
    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        window.location.href = "/account";
        return;
        setCreated(data.login);
        setMessage({ kind: "ok", text: data.message });
        setForm({ login: "", email: "", password: "", confirm: "" });
      } else {
        setErrors(data.errors ?? {});
        setMessage({ kind: "bad", text: data.message ?? "Não foi possível criar a conta." });
      }
    } catch {
      setMessage({ kind: "bad", text: "Falha de conexão com o servidor do site." });
    } finally {
      setLoading(false);
    }
  }

  if (created) {
    return (
      <div>
        <div className="alert ok">{message?.text}</div>
        <p style={{ color: "var(--muted)" }}>
          Entre com o login <strong style={{ color: "var(--gold-bright)" }}>{created}</strong> e a senha que você escolheu.
        </p>
        <div className="hero-cta" style={{ justifyContent: "flex-start", marginTop: 20 }}>
          <WebClientLink className="btn btn-crimson">Jogar no Navegador</WebClientLink>
          <button className="btn btn-ghost" onClick={() => { setCreated(null); setMessage(null); }}>Criar outra conta</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      {message && <div className={`alert ${message.kind}`}>{message.text}</div>}
      <div className="field">
        <label htmlFor="login">Login</label>
        <input id="login" value={form.login} onChange={set("login")} maxLength={10} autoComplete="username" className={errors.login ? "invalid" : ""} placeholder="seu_login" />
        {errors.login ? <div className="err">{errors.login}</div> : <div className="hint">De 4 a 10 caracteres: letras, números ou _.</div>}
      </div>
      <div className="field">
        <label htmlFor="email">E-mail</label>
        <input id="email" type="email" value={form.email} onChange={set("email")} maxLength={60} autoComplete="email" className={errors.email ? "invalid" : ""} placeholder="voce@email.com" />
        {errors.email && <div className="err">{errors.email}</div>}
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="password">Senha</label>
          <input id="password" type="password" value={form.password} onChange={set("password")} maxLength={20} autoComplete="new-password" className={errors.password ? "invalid" : ""} />
          {errors.password ? <div className="err">{errors.password}</div> : <div className="hint">De 4 a 20 caracteres.</div>}
        </div>
        <div className="field">
          <label htmlFor="confirm">Confirmar senha</label>
          <input id="confirm" type="password" value={form.confirm} onChange={set("confirm")} maxLength={20} autoComplete="new-password" className={errors.confirm ? "invalid" : ""} />
          {errors.confirm && <div className="err">{errors.confirm}</div>}
        </div>
      </div>
      <button className="btn btn-gold" type="submit" disabled={loading} style={{ width: "100%", marginTop: 8 }}>
        {loading ? "Criando..." : "Criar minha conta"}
      </button>
    </form>
  );
}
