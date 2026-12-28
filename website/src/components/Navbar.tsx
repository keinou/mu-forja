"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { site } from "@/config/site";
import { Emblem } from "./Emblem";
import { useAuth } from "./AuthProvider";

export function Navbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const { loading, account, logout } = useAuth();

  const links = [
    { href: "/", label: "Início" },
    { href: "/rankings", label: "Ranking" },
    { href: "/dungeons", label: "Dungeons" },
    { href: "/market", label: "Mercado" },
    { href: "/bestiary", label: "Bestiário" },
    { href: "/battlepass", label: "Passe" },
    { href: "/vip", label: "VIP" },
    { href: "/docs", label: "Docs" },
    { href: "/downloads", label: "Downloads" },
    { href: "/account", label: "Minha Conta" },
  ];

  return (
    <header className="nav">
      <div className="container nav-inner">
        <Link href="/" className="brand" onClick={() => setOpen(false)}>
          <Emblem className="brand-emblem" />
          <span className="brand-name">
            {site.name} <span className="brand-dot">·</span> <span className="brand-season">Season 6</span>
          </span>
        </Link>
        <nav className={"nav-links " + (open ? "open" : "")}>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={pathname === l.href ? "active" : ""} onClick={() => setOpen(false)}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="nav-right">
          {loading ? (
            <span className="nav-user-skeleton" aria-hidden="true" />
          ) : account ? (
            <div className="nav-user">
              <button type="button" className="nav-user-btn" onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-haspopup="menu">
                <span className="side-avatar sm">{account.loginName.slice(0, 2).toUpperCase()}</span>
                <span className="nav-user-name">{account.loginName}</span>
              </button>
              <button type="button" className="nav-sair" onClick={() => void logout()}>Sair</button>
              {menu ? (
                <div className="nav-user-menu" role="menu">
                  <Link href="/account" role="menuitem" onClick={() => setMenu(false)}>Minha Conta</Link>
                  <Link href="/account?tab=market" role="menuitem" onClick={() => setMenu(false)}>Meu Mercado & Joias</Link>
                  <Link href="/account?tab=security" role="menuitem" onClick={() => setMenu(false)}>Trocar Senha</Link>
                  <button type="button" role="menuitem" onClick={() => void logout()}>Sair</button>
                </div>
              ) : null}
            </div>
          ) : (
            <>
              <Link href="/register" className="btn btn-ghost btn-sm nav-register">Cadastrar</Link>
              <Link href="/login" className="btn btn-accent btn-sm nav-login">Entrar</Link>
            </>
          )}
          <button className="nav-toggle" aria-label="Abrir menu" onClick={() => setOpen((v) => !v)}>☰</button>
        </div>
      </div>
    </header>
  );
}
