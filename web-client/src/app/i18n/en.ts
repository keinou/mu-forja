/** English text of the app shell (`src/app`). See src/i18n/readme.md. */

const en = {
  'notify.wsError': 'WebSocket connection error',
  'notify.connectionLost': 'Connection to the server was lost',
  'notify.serverListLost': 'Connection to the server list was lost',
  'notify.helperStarted': 'MU Helper started',
  'notify.helperStopped': 'MU Helper stopped',
  'notify.helperSafeZone': 'MU Helper cannot start in a safe zone',
  'notify.helperCost': 'MU Helper has consumed {total} Zen',
  'notify.zenCap': 'You cannot carry more than 2,000,000,000 Zen',
  'notify.cannotSell': 'This item cannot be sold',
  'notify.merchantRefuses': 'The merchant does not want that item',
  'notify.learnedSkill': 'You have learned {name}',
  'notify.storageOpen': 'You cannot use items while the storage is open',
  'notify.upgradeNeedsServer': 'Upgrading needs a server',
  'notify.noAnswerRestored': 'The server did not answer - item restored',
  'notify.cannotBuy': 'You cannot buy that item',
  /** `buildCheck.ts`: a new build is out during a game session. */
  'collection.title': 'Forge Collection',
  'collection.subtitle': '{reg} / {total} items registered (account-wide)',
  'collection.pvpNote': 'PvP: 50%',
  'collection.sync': 'Sync',
  'collection.capDef': 'Defense',
  'collection.capHp': 'Max HP',
  'collection.capDmg': 'Damage',
  'collection.tabItems': 'Items',
  'collection.tabSets': 'Sets',
  'collection.searchPlaceholder': 'Search item or set...',
  'collection.unregistered': 'Empty',
  'collection.registerBtn': 'Register ({tier})',
  'collection.maxed': 'Max tier',
  'collection.needInBag': 'In bag',
  'collection.footerHint': 'Registering an item permanently consumes it and grants account-wide bonuses.',
  'collection.confirmTitle': 'Confirm Registration',
  'collection.confirmBody': 'Register {name} ({tier}) from inventory slot {slot} into the Forge Collection?',
  'collection.confirmWarn': 'Warning: the item will be permanently consumed!',
  'collection.cancel': 'Cancel',
  'collection.confirmOk': 'Consume & Register',
  'notify.updateAvailable': 'A new version is out: the page reloads once you are back at the server list.',
};

export default en;

declare module '@/i18n' {
  interface TextOwners {
    'src/app': typeof en;
  }
}
