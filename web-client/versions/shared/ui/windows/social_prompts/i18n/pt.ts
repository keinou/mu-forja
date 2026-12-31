/** Portuguese text of the `social_prompts` window. */

import type en from './en';

export default {
  'social.partyInvite': '{name} convida você para o grupo.',
  'social.guildJoin': '{name} quer entrar na sua Guild.',
  'social.guildWar': '{name} declara guerra à sua Guild.',
  'social.battleSoccer': '{name} desafia sua Guild para o Battle Soccer.',
  'social.allianceOffer': '{name} oferece uma aliança de Guilds.',
  'social.allianceLeave': '{name} quer sair da aliança.',
  'social.hostilityDeclare': '{name} declara as Guilds hostis.',
  'social.hostilityEnd': '{name} quer encerrar a hostilidade.',
  'social.friendRequest': '{name} quer adicionar você como amigo.',
} satisfies Partial<Record<keyof typeof en, string>>;
