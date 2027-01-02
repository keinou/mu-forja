/**
 * Identidade do servidor — troque o nome, a frase e os links aqui, em um só lugar.
 */
export const site = {
  name: "MU FORJA",
  shortName: "FORJA",
  tagline: "Forje seu destino",
  description:
    "Season 6 Episode 3 com 60+ FPS, client para navegador e um sistema de craft feito para modificar seus itens de verdade.",
  season: "Season 6 Ep 3",
  rates: {
    experience: "Dinâmica 200x → 80x",
    masterExperience: "Dinâmica 100x → 40x",
    zen: "x3",
    drop: "40%",
    maxLevel: "400",
  },
  links: {
    /**
     * Client web. Deixe o host vazio para usar automaticamente o mesmo endereço
     * pelo qual o visitante abriu o site (funciona em localhost e pela rede local/LAN).
     * Para fixar um endereço, use por exemplo "http://192.168.0.10".
     */
    webClientHost: "",
    webClientPort: 5173,
    webClientPath: "/online",
    adminPanel: "http://localhost/",
    discord: "",
  },
  /** Caminho local do client MuMain (apenas informativo na página de downloads). */
  pcClientPath: "D:\\dev\\MuClient",
  /**
   * Horários clássicos dos eventos (hora do servidor).
   * Ajuste aqui se mudar a agenda no OpenMU.
   */
  events: [
    { id: "bc", name: "Blood Castle", intervalMinutes: 120, offsetMinutes: 0 },
    { id: "ds", name: "Devil Square", intervalMinutes: 120, offsetMinutes: 30 },
    { id: "cc", name: "Chaos Castle", intervalMinutes: 120, offsetMinutes: 60 },
    { id: "gi", name: "Golden Invasion", intervalMinutes: 120, offsetMinutes: 105 },
  ],
  eventScheduleNote: "Horário do servidor (Brasília): BC a cada 2h na hora cheia; DS a cada 2h às :30; CC a cada 2h às :00 das horas ímpares; Golden Invasion a cada 2h às :45 das horas ímpares",
} as const;

/** Monta o link do client web a partir do host atual do navegador. */
export function webClientUrl(hostname = "localhost"): string {
  const host = site.links.webClientHost || `http://${hostname}`;
  return `${host}:${site.links.webClientPort}${site.links.webClientPath}`;
}
