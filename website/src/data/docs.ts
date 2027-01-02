export type DocBlock =
  | { type: "p"; text: string }
  | { type: "h"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "callout"; title: string; text: string }
  | { type: "keys"; items: { key: string; label: string }[] }
  | { type: "table"; headers: string[]; rows: string[][] };

export interface DocTopic {
  id: string;
  title: string;
  keywords: string[];
  blocks: DocBlock[];
}

export interface DocSection {
  id: string;
  title: string;
  topics: DocTopic[];
}

export const DOC_SECTIONS: DocSection[] = [
  {
    id: "inicio",
    title: "Começando",
    topics: [
      {
        id: "rates",
        title: "Começando & Rates do Servidor",
        keywords: ["exp", "drop", "reset", "classe", "zen", "bless", "medium"],
        blocks: [
          { type: "p", text: "O MU FORJA é um servidor Season 6 Episode 3 de ritmo médio. Todas as 7 classes iniciais estão liberadas desde o nível 1: Dark Wizard, Dark Knight, Fairy Elf, Magic Gladiator, Dark Lord, Summoner e Rage Fighter." },
          {
            type: "table",
            headers: ["Regra", "Valor no servidor"],
            rows: [
              ["Experiência", "Dinâmica por resets (Medium-Hard): 200x → 80x"],
              ["Master EXP", "Metade da EXP normal: 100x → 40x"],
              ["Zen", "3x"],
              ["Drop de Joias", "0,6%"],
              ["Drop Excellent", "0,15%"],
              ["Jewel of Bless", "85% de sucesso base, 95% com VIP (até +6); se falhar, o item perde 1 nível"],
              ["Poções", "Empilham até 255"],
              ["Nível máximo", "400"],
            ],
          },
          { type: "h", text: "EXP Dinâmica por Resets (Medium-Hard)" },
          { type: "p", text: "A experiência cai conforme o personagem acumula resets, para que 100 resets sejam uma jornada longa. A Master EXP é sempre metade da EXP normal da faixa. O VIP soma +25% multiplicando em cima da faixa atual." },
          {
            type: "table",
            headers: ["Resets", "EXP", "Master EXP", "EXP VIP (+25%)", "Master EXP VIP (+25%)"],
            rows: [
              ["0 – 10", "200x", "100x", "250x", "125x"],
              ["11 – 25", "160x", "80x", "200x", "100x"],
              ["26 – 50", "120x", "60x", "150x", "75x"],
              ["51 – 75", "100x", "50x", "125x", "62,5x"],
              ["76 – 100", "80x", "40x", "100x", "50x"],
            ],
          },
          { type: "h", text: "Sistema de /reset" },
          {
            type: "table",
            headers: ["Regra", "Valor"],
            rows: [
              ["Nível exigido", "400"],
              ["Nível depois do reset", "1"],
              ["Limite", "100 resets"],
              ["Pontos por reset", "Escalonados por faixa (substituem os pontos anteriores)"],
              ["Custo em Zen", "8.000.000 × número do reset (VIP: 6.000.000 × número do reset)"],
            ],
          },
          {
            type: "table",
            headers: ["Faixa de resets", "Pontos por reset", "Acumulado no fim da faixa"],
            rows: [
              ["1 – 10", "350", "3.500"],
              ["11 – 25", "300", "8.000"],
              ["26 – 50", "275", "14.875"],
              ["51 – 75", "225", "20.500"],
              ["76 – 100", "200", "25.500 (+ ~2.000 do nível 400)"],
            ],
          },
          { type: "callout", title: "VIP no reset", text: "Contas VIP pagam 25% menos Zen no /reset e ganham +25% de EXP e Master EXP sobre a faixa atual. O /reset e o /resetinfo mostram o custo em Zen, o número do reset, os pontos e a faixa de EXP dinâmica." },
        ],
      },      {
        id: "atalhos",
        title: "Atalhos & Comandos",
        keywords: ["j", "d", "f8", "f9", "f10", "f11", "comando", "/reset", "/sell", "/market"],
        blocks: [
          { type: "p", text: "As janelas personalizadas do client PC abrem pelas teclas abaixo. Os comandos de chat continuam disponíveis." },
          {
            type: "keys",
            items: [
              { key: "J", label: "Banco de Joias" },
              { key: "D", label: "Dungeon — Cripta da Forja" },
              { key: "F8", label: "Bestiário" },
              { key: "F9", label: "Passe da Forja" },
              { key: "F10", label: "VIP" },
              { key: "F11", label: "Mercado" },
            ],
          },
          {
            type: "table",
            headers: ["Comando", "O que faz"],
            rows: [
              ["/reset", "Reseta o personagem no nível 400 (até 100 resets). Mostra custo em Zen, número do reset, pontos e faixa de EXP dinâmica."],
              ["/resetinfo", "Mostra o próximo reset, o custo em Zen (com desconto VIP), os pontos e a faixa de EXP dinâmica."],
              ["/add str|agi|vit|ene|cmd <pontos>", "Distribui pontos livres. Também existem /addstr, /addagi, /addvit, /addene e /addcmd."],
              ["/post <mensagem>", "Envia uma mensagem global."],
              ["/jbank", "Mostra o saldo do Banco de Joias."],
              ["/jbank deposit <moeda> [quantidade]", "Deposita bless, soul, chaos, life, creation ou zen."],
              ["/jbank withdraw <moeda> <quantidade>", "Retira do Banco de Joias."],
              ["/sell <slot 1..64> <preço> <moeda>", "Anuncia um item da mochila. Moedas: zen, bless, soul, chaos, life, creation."],
              ["/market", "Resumo do Mercado."],
              ["/market list [busca]", "Lista anúncios."],
              ["/market buy <id>", "Compra um anúncio. O item vai para as entregas."],
              ["/market cancel <id>", "Cancela o seu anúncio."],
              ["/market claim", "Recebe entregas pendentes na mochila."],
              ["/dungeon enter <1..5> [party]", "Entra na Cripta da Forja. Sem party, a entrada é solo."],
              ["/dungeon leave", "Sai da dungeon."],
              ["/vip", "Mostra o status VIP da conta."],
              ["/pkclear", "Limpa o status PK pagando Zen."],
              ["/clearinv", "Registrado no servidor, mas desativado agora."],
              ["/bestiary", "Mostra o progresso do Bestiário."],
              ["/pet <nome|número>", "Equipa um mini-pet desbloqueado. /pet off remove."],
              ["/pass", "Mostra o Passe da Forja. /pass claim resgata recompensas."],
              ["/ware [1..5]", "Troca o baú ativo."],
            ],
          },
          { type: "callout", title: "Compra no Mercado", text: "Não existe um comando /buy separado. A compra é /market buy <id>, ou pelos botões da janela F11 e da página /market." },
        ],
      },
    ],
  },
  {
    id: "sistemas",
    title: "Sistemas",
    topics: [
      {
        id: "bestiario",
        title: "Bestiário & Mini-Pets 3D (F8)",
        keywords: ["bestiario", "pet", "f8", "kills", "bonus"],
        blocks: [
          { type: "p", text: "O Bestiário cataloga 368 monstros. O progresso é por personagem. Ao completar a meta de abates, o personagem desbloqueia uma miniatura 3D que os outros jogadores também veem, e ganha um bônus passivo permanente que vale mesmo sem equipar o pet." },
          {
            type: "table",
            headers: ["Categoria", "Abates necessários"],
            rows: [
              ["Monstros Lv 1–25", "5.000"],
              ["Monstros Lv 26–50", "12.000"],
              ["Monstros Lv 51–80", "25.000"],
              ["Monstros Lv 81–110", "45.000"],
              ["Monstros Lv 111+", "75.000"],
              ["Dourados", "500"],
              ["Bosses", "750"],
              ["Kundun, Selupan e Nightmare", "1.000"],
            ],
          },
          { type: "p", text: "Os bônus acumulados têm teto: 120 de HP máximo, 30 de dano físico, 30 de dano mágico, 30 de defesa e 10% de Zen." },
          { type: "keys", items: [{ key: "F8", label: "Abrir o Bestiário" }] },
        ],
      },      {
        id: "dungeon",
        title: "Dungeon Instanciada — Cripta da Forja (D)",
        keywords: ["dungeon", "cripta", "solo", "party", "loot", "excellent", "ranking", "gorgon", "mecanica", "reset"],
        blocks: [
          { type: "p", text: "A Cripta da Forja é uma arena privada para Solo ou Party, com limite de 10 minutos. Os 5 tiers usam as mesmas 3 ondas e o mesmo Boss, o Lorde Gorgon. O que muda é a força dos monstros e as mecânicas do Boss." },
          { type: "h", text: "Ondas" },
          { type: "ul", items: [
            "Wave 1: Skeleton Warrior, Skeleton Archer e Lich.",
            "Wave 2: Hell Hound, Poison Bull e Dark Knight.",
            "Wave 3: Death Gorgon, Death Knight e Cursed Wizard.",
            "Boss: Lorde Gorgon.",
          ] },
          {
            type: "table",
            headers: ["Tier", "Nome", "Recomendado", "HP das waves", "HP do Lorde Gorgon", "Dano/Defesa"],
            rows: [
              ["1", "Normal", "3–5+ Resets (Solo) · Lv 350+ (Party)", "3,5×", "450.000", "base do tier"],
              ["2", "Veterano", "8–10+ Resets (Solo) · 5+ Resets (Party)", "8×", "1.200.000", "2,2× o T1"],
              ["3", "Pesadelo", "15+ Resets (Solo) · 10+ Resets (Party)", "16×", "2.800.000", "3,5× o T1"],
              ["4", "Inferno", "22+ Resets (Solo) · 15+ Resets (Party)", "30×", "6.000.000", "5× o T1"],
              ["5", "Mítico", "28–30 Resets (Quase Full) · 22+ Resets (Party)", "55×", "12.000.000", "7× o T1"],
            ],
          },
          { type: "callout", title: "Limite diário", text: "1 entrada por dia em conta Free e 3 entradas por dia em conta VIP. O limite é por conta e reinicia à meia-noite, horário de Brasília." },
          { type: "h", text: "Mecânicas do Lorde Gorgon" },
          { type: "p", text: "As mecânicas são liberadas conforme o tier e continuam valendo nos tiers seguintes. Círculos vermelhos no chão são perigo. O círculo dourado é a zona segura." },
          {
            type: "table",
            headers: ["Mecânica", "A partir de", "Como funciona"],
            rows: [
              ["Fenda Sísmica", "T1", "A cada ~14s, círculo vermelho de raio 4 no Boss por 3s. Quem sair não toma dano. Quem ficar perde de 55% (T1) a 85% (T5) do HP máximo."],
              ["Fúria da Forja", "T1", "Uma vez, a 25% HP: +35% de dano, mecânicas mais rápidas e AoE 30% mais forte."],
              ["Poças da Cripta", "T2", "A cada ~18s, círculos vermelhos de raio 3 sob até 2 jogadores por 2,5s. Quem ficar perde de 60% a 85% do HP máximo."],
              ["Guardas da Cripta", "T3", "Uma vez, a 60% HP: surgem 2 guardas. Se não morrerem em 12s, cada guarda vivo cura 12% do HP máximo do Boss."],
              ["Escudo da Cripta", "T4", "A 50% HP o Boss fica invulnerável até os 2 Cristais serem destruídos. No T5 o escudo volta a 20% HP."],
              ["Colapso da Forja", "T5", "A 35% HP e depois a cada 28s: corra para o círculo dourado em 3,5s. Quem ficar fora perde 90% do HP máximo."],
            ],
          },
          { type: "p", text: "O ranking de velocidade é separado entre Solo e Party, cronometrado em milissegundos. Veja em /dungeons." },
          { type: "h", text: "Loot randomizado com chance por item" },
          { type: "p", text: "Ao derrotar o Boss, cada participante recebe o próprio sorteio. Zen e joias vão para o Banco de Joias. Itens raros vão para a mochila; se ela estiver cheia, o item é deixado no chão em Lorencia depois do retorno." },
          {
            type: "table",
            headers: ["Item", "T1", "T2", "T3", "T4", "T5"],
            rows: [
              ["Zen (100%)", "1,5M–3M", "4M–7M", "8M–14M", "15M–26M", "30M–50M"],
              ["Jewel of Bless (100%)", "1–2", "1–3", "2–4", "3–6", "5–8"],
              ["Jewel of Soul", "45% · 1", "100% · 1–2", "100% · 1–3", "100% · 2–4", "100% · 4–6"],
              ["Jewel of Chaos", "25% · 1", "45% · 1", "80% · 1–2", "100% · 1–2", "100% · 2–3"],
              ["Jewel of Life", "10% · 1", "25% · 1", "45% · 1", "85% · 1–3", "100% · 2–4"],
              ["Jewel of Creation", "5% · 1", "12% · 1", "25% · 1", "55% · 1–2", "90% · 1–3"],
              ["Item Excellent", "15%", "28%", "45%", "70%", "100%"],
              ["Loch's Feather / Crest of Monarch", "2%", "6%", "12%", "20%", "30%"],
              ["Baú Jackpot de Joias", "3%", "6%", "10%", "15%", "25%"],
            ],
          },
          { type: "p", text: "O Jackpot acrescenta +3 Bless, +3 Soul, +2 Chaos, +1 Life e +1 Creation. Loch's Feather e Crest of Monarch são o mesmo item (grupo 13, número 14): nível 0 é a Feather, nível 1 é o Crest. O Excellent pode vir com 1–4 opções, Luck e Skill, conforme o tier." },
          { type: "keys", items: [{ key: "D", label: "Abrir a Dungeon" }] },
        ],
      },
      {
        id: "mercado",
        title: "Mercado de Jogadores (F11 & /market)",
        keywords: ["mercado", "market", "sell", "escrow", "excellent", "ancient"],
        blocks: [
          { type: "p", text: "O Mercado permite comprar e vender itens por Zen ou Joias: Bless, Soul, Chaos, Life e Creation. O item anunciado fica em custódia (escrow) até a venda ou o cancelamento." },
          { type: "ul", items: [
            "No jogo, a tecla F11 abre o Mercado. A aba Vender Item lista a mochila e publica o anúncio sem digitar comando.",
            "No site, /market mostra os anúncios e a conta em /account permite vender itens da mochila.",
            "Filtros: tipo (Armas, Armaduras, Asas, Joias, Outros), moeda e status (Excellent, Luck, Skill, Ancient).",
            "Depois da compra ou do cancelamento, use Receber entregas, ou /market claim, para colocar o item na mochila.",
          ] },
          { type: "keys", items: [{ key: "F11", label: "Abrir o Mercado" }] },
        ],
      },
      {
        id: "jbank",
        title: "Banco de Joias (J)",
        keywords: ["jbank", "joias", "banco", "bless"],
        blocks: [
          { type: "p", text: "O Banco de Joias é o painel da tecla J, junto ao inventário. Ele guarda Bless, Soul, Chaos, Life, Creation e Zen fora da mochila." },
          { type: "p", text: "O saldo é usado pelo Mercado e recebe o Zen e as joias sorteados na Dungeon. Depósito e saque também funcionam por /jbank deposit e /jbank withdraw." },
          { type: "keys", items: [{ key: "J", label: "Abrir o Banco de Joias" }] },
        ],
      },      {
        id: "passe",
        title: "Passe da Forja (F9)",
        keywords: ["passe", "battle pass", "f9", "missao"],
        blocks: [
          { type: "p", text: "O Passe da Forja tem 30 níveis e 800 XP por nível, num ritmo de cerca de 20 dias. Há Trilha Gratuita e Trilha Premium." },
          { type: "ul", items: [
            "Abates: 1 XP a cada 5 kills, com teto de 300 XP por dia.",
            "Diária: 500 kills, +350 XP.",
            "Diária: concluir 1 Dungeon, +300 XP.",
            "Diária: concluir 1 Blood Castle, Devil Square ou Chaos Castle, +250 XP.",
            "Semanal: 5.000 kills, +1.200 XP.",
            "Semanal: 5 monstros dourados ou chefes, +800 XP.",
            "Semanal: 3 resets, +800 XP.",
          ] },
          { type: "p", text: "/pass mostra o progresso e /pass claim resgata as recompensas disponíveis." },
          { type: "keys", items: [{ key: "F9", label: "Abrir o Passe da Forja" }] },
        ],
      },
      {
        id: "vip",
        title: "VIP & Multi-Baú (F10)",
        keywords: ["vip", "bau", "vault", "f10"],
        blocks: [
          { type: "p", text: "Existe um único plano VIP, comparado ao plano Free." },
          {
            type: "table",
            headers: ["Benefício", "Free", "VIP"],
            rows: [
              ["EXP e Master EXP", "EXP dinâmica da faixa (200x → 80x)", "+25% sobre a faixa atual"],
              ["Zen no /reset", "Custo normal", "-25%"],
              ["Baús", "1 baú", "+2 baús extras (3 baús)"],
              ["Chaos Machine e Joias", "Taxa padrão", "+10% de chance"],
              ["Dungeons por dia", "1", "3"],
            ],
          },
          { type: "p", text: "Os baús podem chegar a 5 no total com baús extras. Na janela do Baú, os botões ◀ 1/5 ▶ trocam o baú ativo. O comando /ware [1..5] faz a mesma troca." },
          { type: "callout", title: "VIP expirado", text: "Se o VIP acabar, os baús extras do VIP que ainda tiverem itens ou Zen continuam acessíveis pelos botões ◀ ▶ e pelo /ware, em modo somente retirada (Remove-Only): você pode retirar itens e Zen, mas não guardar novos até renovar o VIP. Nenhum item é perdido. Baús extras vazios ficam bloqueados até o VIP voltar." },
          { type: "keys", items: [{ key: "F10", label: "Abrir o VIP" }] },
        ],
      },
    ],
  },
  {
    id: "mundo",
    title: "Mundo & Client",
    topics: [
      {
        id: "spots",
        title: "Spots, Lojas NPC & Eventos",
        keywords: ["spot", "arena", "loja", "npc", "blood castle", "evento"],
        blocks: [
          { type: "p", text: "Há 18 mapas de caça com spots densos: Lorencia, Dungeon, Devias, Noria, Lost Tower, Arena, Atlans, Tarkan, Icarus, Aida, Kanturu I, Kanturu III, Elvenland, Swamp of Calmness, Raklion, Vulcanus, Karutan 1 e Karutan 2." },
          { type: "p", text: "A Arena tem 12 jaulas de monstros, separadas do campo e dos NPCs." },
          { type: "p", text: "As lojas NPC vendem scrolls e orbs das classes, além de convites de Blood Castle e Devil Square." },
          { type: "p", text: "Blood Castle 1–8 entrega Jewel of Chaos com 100% de chance na recompensa." },
          {
            type: "table",
            headers: ["Evento", "Agenda"],
            rows: [
              ["Blood Castle", "A cada 2 horas, na hora cheia"],
              ["Devil Square", "A cada 2 horas, às :30"],
              ["Chaos Castle", "A cada 2 horas, às :00 das horas ímpares"],
              ["Golden Invasion", "A cada 2 horas, às :45 das horas ímpares"],
            ],
          },
        ],
      },
      {
        id: "launcher",
        title: "Launcher & Atualizações",
        keywords: ["launcher", "download", "sha", "versao", "patch"],
        blocks: [
          { type: "p", text: "Baixe o MU FORJA Launcher em /downloads, coloque-o em uma pasta vazia e abra. Ele baixa e atualiza o client automaticamente." },
          { type: "p", text: "Cada arquivo do patch é conferido por SHA-256 antes de ser aplicado." },
          { type: "p", text: "O client PC confere a versão publicada ao abrir, a cada 2 minutos e em cada reconexão. O servidor também recusa o client desktop desatualizado. Se sair patch novo, feche o jogo e abra pelo Launcher." },
          { type: "callout", title: "Jogo aberto durante um patch", text: "Um Main.exe antigo que ficou aberto não deve continuar jogando depois de uma atualização. Atualize pelo MU FORJA Launcher." },
        ],
      },
    ],
  },
];