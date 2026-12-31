/** Portuguese text of the `guild` module. */

import type en from './en';

export default {
  'guild.memberLeft': '{name} saiu da Guild.',
  'guild.youLeft': 'Você saiu da Guild.',
  'guild.disbanded': 'A Guild foi dissolvida.',
  'guild.memberRemoved': 'O membro foi removido da Guild.',
  'guild.onlyMasterRemoves': 'Só o mestre da Guild pode remover membros.',
  'guild.wrongPassword': 'A senha que você digitou está incorreta.',
  'guild.created': 'A Guild foi criada.',
  'guild.nameTaken': 'Esse nome de Guild já está em uso.',
  'guild.createFailed': 'Não foi possível criar a Guild.',
  'guild.joinRefused': 'O mestre da Guild recusou seu pedido.',
  'guild.joined': 'Você entrou na Guild.',
  'guild.isFull': 'A Guild está cheia.',
  'guild.masterUnavailable': 'O mestre da Guild não está disponível.',
  'guild.masterBusy': 'O mestre da Guild está ocupado. Tente mais tarde.',
  'guild.needLevel6':
    'Você precisa de pelo menos Level 6 para entrar em uma Guild.',
} satisfies Partial<Record<keyof typeof en, string>>;
