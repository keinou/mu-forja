/** Portuguese text of the `guild_war` module. */

import type en from './en';

export default {
  'guild.warNotFound': 'Essa Guild não existe.',
  'guild.warRequestSent':
    'O pedido de guerra foi enviado ao mestre da Guild.',
  'guild.warMasterOffline': 'Esse mestre de Guild não está online.',
  'guild.warNotInGuild': 'Você não pertence a nenhuma Guild.',
  'guild.warRequestFailed': 'O pedido de guerra falhou.',
  'guild.warOnlyMaster': 'Só o mestre da Guild pode declarar guerra.',
  'guild.warAlready': 'Sua Guild já está em guerra.',
  'guild.soccerStarted': 'O Battle Soccer contra {name} começou.',
  'guild.warStarted': 'A guerra de Guilds contra {name} começou.',
  'guild.warWon': 'Sua Guild venceu a guerra.',
  'guild.warLost': 'Sua Guild perdeu a guerra.',
  'guild.warCancelled': 'A guerra de Guilds foi cancelada.',
  'guild.warCancelledByOther': 'O outro mestre de Guild cancelou a guerra.',
  'guild.warEnded': 'A guerra de Guilds terminou.',
  'guild.relFailed': 'Falhou',
  'guild.relNotFound': 'Essa Guild não existe.',
  'guild.relNoAuthorization': 'Você não tem permissão para fazer isso.',
  'guild.relAlreadyAlliance': 'Já pertence a uma aliança de Guilds',
  'guild.relAlreadyHostile': 'As duas Guilds já são rivais.',
  'guild.relAllianceExists': 'Essa Guild já tem uma aliança.',
  'guild.relHostileExists': 'Essa Guild já é rival de outra.',
  'guild.relNoAlliance': 'Não há aliança para deixar.',
  'guild.relNoHostility': 'Não há rivalidade para encerrar.',
  'guild.relNotAllianceMaster': 'Não é mestre da aliança de Guilds',
  'guild.relNotRival': 'Essa Guild não é sua rival.',
  'guild.relIncomplete':
    'Requisitos incompletos para criar uma aliança de Guilds',
  'guild.relAllianceFull': 'A aliança está cheia.',
  'guild.relCancelled': 'O pedido foi cancelado.',
  'guild.allianceFormed': 'A aliança de Guilds foi formada.',
  'guild.allianceDissolved': 'A aliança de Guilds foi dissolvida.',
  'guild.nowHostile': 'As Guilds agora são rivais.',
  'guild.hostilityEnded': 'A rivalidade terminou.',
  'guild.allianceRemoved': 'A Guild foi removida da aliança.',
  'guild.allianceRemoveFailed':
    'Não foi possível remover essa Guild da aliança.',
} satisfies Partial<Record<keyof typeof en, string>>;
