"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { site } from "@/config/site";
import { Emblem } from "./Emblem";
import { useAuth } from "./AuthProvider";

const links = [
  { href: "/", label: "Início" },
  { href: "/rankings", label: "Ranking" },
  { href: "/market", label: "Mercado" },
  { href: "/docs/drops", label: "Drops" },
  { href: "/dungeons", label: "Dungeons" },
  { href: "/vip", label: "VIP" },
  { href: "/docs", label: "Docs" },
];

export function Navbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const { account, loading, logout } = useAuth();

  useEffect(() => {
    setMenu(false);
    setOpen(false);
  }, [pathname]);

  return (
    <header className="nav">
      <div className="container nav-inner">
        <Link href="/" className="brand" onClick={() => setOpen(false)}>
          <Emblem className="brand-emblem" />
          <span className="brand-word">
            <span className="brand-name">{site.name}</span>
            <span className="brand-sub">S6</span>
          </span>
        </Link>

        <nav className={"nav-links " + (open ? "open" : "")} aria-label="Navegação principal">
          {links.map((l) => {
            const active =
              l.href === "/"
                ? pathname === "/"
                : l.href === "/docs"
                  ? pathname === "/docs" || pathname.startsWith("/docs/arvore")
                  : pathname.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={active ? "active" : ""}
                onClick={() => setOpen(false)}
              >
                {l.label}
              </Link>
            );
          })}
          <Link
            href="/downloads"
            className={"nav-mobile-only " + (pathname === "/downloads" ? "active" : "")}
            onClick={() => setOpen(false)}
          >
            Downloads
          </Link>
          <Link
            href="/account"
            className={"nav-mobile-only " + (pathname === "/account" ? "active" : "")}
            onClick={() => setOpen(false)}
          >
            Minha Conta
          </Link>
        </nav>

        <div className="nav-right">
          {loading ? (
            <span className="nav-user-skeleton" aria-hidden="true" />
          ) : account ? (
            <div className="nav-user">
              <button
                type="button"
                className="nav-user-btn"
                onClick={() => setMenu((v) => !v)}
                aria-expanded={menu}
                aria-haspopup="menu"
              >
                <span className="side-avatar sm">{account.loginName.slice(0, 2).toUpperCase()}</span>
                <span className="nav-user-name">{account.loginName}</span>
              </button>
              <button type="button" className="nav-sair" onClick={() => void logout()}>Sair</button>
              {menu ? (
                <div className="nav-user-menu" role="menu">
                  <Link href="/account" role="menuitem" onClick={() => setMenu(false)}>Minha Conta</Link>
                  <Link href="/account?tab=arvore" role="menuitem" onClick={() => setMenu(false)}>Árvore Passiva</Link>
                  <Link href="/account?tab=bestiary" role="menuitem" onClick={() => setMenu(false)}>Bestiário &amp; Pets</Link>
                  <Link href="/account?tab=battlepass" role="menuitem" onClick={() => setMenu(false)}>Passe da Forja</Link>
                  <Link href="/account?tab=market" role="menuitem" onClick={() => setMenu(false)}>Meu Mercado &amp; Joias</Link>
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
          <button
            type="button"
            className="nav-toggle"
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "✕" : "☰"}
          </button>
        </div>
      </div>
    </header>
  );
}
