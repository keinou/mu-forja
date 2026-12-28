import type { Metadata } from "next";
import { site } from "@/config/site";
import { Corners } from "@/components/Corners";
import { RegisterForm } from "./RegisterForm";

export const metadata: Metadata = { title: `Criar conta — ${site.name}` };

export default function RegisterPage() {
  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <span className="eyebrow">Junte-se ao reino</span>
          <h1>Criar Conta</h1>
          <p>Cadastre-se gratuitamente e comece sua jornada em {site.name}.</p>
        </div>
      </section>
      <section className="container" style={{ paddingBottom: 40 }}>
        <div className="panel panel-ornate form-shell" style={{ maxWidth: 1000, margin: "0 auto" }}>
          <Corners />
          <div className="form-aside">
            <span className="eyebrow">Bem-vindo</span>
            <h2 className="gold-text">{site.tagline}</h2>
            <p style={{ color: "var(--muted)" }}>Uma conta serve para o client PC e para o navegador.</p>
            <ul>
              <li>{site.season} com 60+ FPS</li>
              <li>Sistema de craft e modificação de itens</li>
              <li>Eventos clássicos: Blood Castle, Devil Square e Chaos Castle</li>
              <li>Jogue pelo navegador ou pelo client PC</li>
            </ul>
          </div>
          <div className="form-body">
            <RegisterForm />
          </div>
        </div>
      </section>
    </>
  );
}
