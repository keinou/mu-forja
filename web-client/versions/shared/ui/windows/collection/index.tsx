import './style.less';
import { observer } from 'mobx-react-lite';
import { useEffect, useMemo, useState } from 'react';
import { t } from '@/i18n';
import { AppState, UIState } from '@/controllers/interface/uiState';
import {
  CAP_DEF,
  CAP_DMG,
  CAP_HP,
  COLLECTION_CATALOG,
  COLLECTION_CATEGORIES,
  Collection,
  TIER_MULT,
  tierLabel,
  type CollectionEntry,
  type InventoryMatch,
} from '@/modules/collection/collection';

function itemSpriteUrl(g: number, n: number): string {
  const host = typeof window !== 'undefined' ? window.location.hostname || 'localhost' : 'localhost';
  return 'http://' + host + ':3001/images/items/muemu_season_6/' + g + '-' + n + '.jpg';
}

function bonusPreview(entry: CollectionEntry, tier: number): string {
  const mult = TIER_MULT[Math.max(0, Math.min(4, tier))] ?? 1;
  const val = entry.w * mult;
  if (entry.kind === 'arma') return '+' + val.toFixed(2) + ' Dano';
  if (entry.kind === 'pet') return '+' + (val * 5).toFixed(0) + ' HP';
  return '+' + val.toFixed(2) + ' DEF';
}

export const CollectionWindow = observer(function CollectionWindow() {
  const [activeCat, setActiveCat] = useState<string>(COLLECTION_CATEGORIES[0].id);
  const [viewMode, setViewMode] = useState<'items' | 'sets'>('items');
  const [search, setSearch] = useState<string>('');
  const [confirmTarget, setConfirmTarget] = useState<{ entry: CollectionEntry; match: InventoryMatch } | null>(null);
  const [chooseOpen, setChooseOpen] = useState(false);
  const [warnStep, setWarnStep] = useState(false);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (ev.key === 'Escape' && Collection.open) {
        ev.preventDefault();
        ev.stopPropagation();
        if (confirmTarget) {
          setConfirmTarget(null);
        } else {
          Collection.setOpen(false);
        }
        return;
      }

      if (!inInput && AppState.uiState === UIState.World && !ev.ctrlKey && !ev.altKey && !ev.metaKey && ev.code === 'KeyN') {
        ev.preventDefault();
        ev.stopPropagation();
        Collection.toggle();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [confirmTarget]);

  const entriesInCat = useMemo(() => {
    const q = search.trim().toLowerCase();
    return COLLECTION_CATALOG.entries.filter(e => {
      if (q) return e.name.toLowerCase().includes(q);
      return e.cat === activeCat;
    });
  }, [activeCat, search]);

  const catCounts = useMemo(() => {
    const map = new Map<string, { reg: number; total: number }>();
    for (const c of COLLECTION_CATEGORIES) map.set(c.id, { reg: 0, total: 0 });
    for (const e of COLLECTION_CATALOG.entries) {
      const cell = map.get(e.cat);
      if (!cell) continue;
      cell.total++;
      if (Collection.getTier(e.id) >= 0) cell.reg++;
    }
    return map;
  }, [Collection.tiers.size, Collection.registeredCount]);

  const setsList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return COLLECTION_CATALOG.sets
      .filter(s => !q || s.name.toLowerCase().includes(q))
      .map(s => {
        const done = s.pieces.filter(id => Collection.getTier(id) >= 0).length;
        return { ...s, done, total: s.pieces.length, complete: done === s.pieces.length && s.pieces.length > 0 };
      });
  }, [search, Collection.tiers.size, Collection.registeredCount]);

  if (!Collection.open) return null;

  const pctDef = Math.min(100, Math.round((Collection.bonusDef / CAP_DEF) * 100));
  const pctHp = Math.min(100, Math.round((Collection.bonusHp / CAP_HP) * 100));
  const pctDmg = Math.min(100, Math.round((Collection.bonusDmg / CAP_DMG) * 100));

  return (
    <div className="forja-collection-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) Collection.setOpen(false); }}>
      <div className="forja-collection-window" role="dialog" aria-label={t('collection.title')}>
        <header className="fc-header">
          <div className="fc-title-wrap">
            <h2>{t('collection.title')}</h2>
            <span className="fc-subtitle">
              {t('collection.subtitle', {
                reg: String(Collection.registeredCount),
                total: String(Collection.totalEntries),
              })}
            </span>
          </div>
          <div className="fc-header-actions">
            <span className="fc-pvp-pill">{t('collection.pvpNote')}</span>
            <button type="button" className="fc-btn-subtle" onClick={() => Collection.requestSync()}>
              {t('collection.sync')}
            </button>
            <button type="button" className="fc-close" onClick={() => Collection.setOpen(false)} aria-label="Fechar">
              ×
            </button>
          </div>
        </header>

        <section className="fc-caps">
          <div className="fc-cap-card">
            <div className="fc-cap-row">
              <span>{t('collection.capDef')}</span>
              <strong>+{Collection.bonusDef} / +{CAP_DEF}</strong>
            </div>
            <div className="fc-bar"><div className="fc-bar-fill fc-bar-def" style={{ width: pctDef + '%' }} /></div>
          </div>
          <div className="fc-cap-card">
            <div className="fc-cap-row">
              <span>{t('collection.capHp')}</span>
              <strong>+{Collection.bonusHp} / +{CAP_HP}</strong>
            </div>
            <div className="fc-bar"><div className="fc-bar-fill fc-bar-hp" style={{ width: pctHp + '%' }} /></div>
          </div>
          <div className="fc-cap-card">
            <div className="fc-cap-row">
              <span>{t('collection.capDmg')}</span>
              <strong>+{Collection.bonusDmg} / +{CAP_DMG}</strong>
            </div>
            <div className="fc-bar"><div className="fc-bar-fill fc-bar-dmg" style={{ width: pctDmg + '%' }} /></div>
          </div>
          <div className="fc-cap-card fc-cap-meta">
            <div>Sets: <strong>{Collection.normalSetsDone}</strong> Normal · <strong>{Collection.ancientSetsDone}</strong> Ancient</div>
            <div>Categorias 100%: <strong>{Collection.catsCompleted}</strong> / {COLLECTION_CATEGORIES.length}</div>
          </div>
        </section>

        <div className="fc-toolbar">
          <button type="button" className="fc-btn-register" onClick={() => { setChooseOpen(v => !v); setConfirmTarget(null); setWarnStep(false); }}>Escolher item</button>
          <div className="fc-tabs">
            <button type="button" className={viewMode === 'items' ? 'active' : ''} onClick={() => setViewMode('items')}>
              {t('collection.tabItems')} ({Collection.totalEntries})
            </button>
            <button type="button" className={viewMode === 'sets' ? 'active' : ''} onClick={() => setViewMode('sets')}>
              {t('collection.tabSets')} ({COLLECTION_CATALOG.sets.length})
            </button>
          </div>
          <input
            type="text"
            className="fc-search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={t('collection.searchPlaceholder')}
          />
        </div>

        <div className="fc-body">
          {viewMode === 'items' && (
            <aside className="fc-sidebar">
              {COLLECTION_CATEGORIES.map(c => {
                const stat = catCounts.get(c.id) ?? { reg: 0, total: 0 };
                const active = !search.trim() && activeCat === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={'fc-cat-btn' + (active ? ' active' : '') + (stat.reg === stat.total && stat.total > 0 ? ' complete' : '')}
                    onClick={() => { setSearch(''); setActiveCat(c.id); }}
                  >
                    <span>{c.labelPt}</span>
                    <span className="fc-cat-count">{stat.reg}/{stat.total}</span>
                  </button>
                );
              })}
            </aside>
          )}

          <main className="fc-content">
            {viewMode === 'items' ? (
              <div className="fc-grid">
                {entriesInCat.map(entry => {
                  const tier = Collection.getTier(entry.id);
                  const registered = tier >= 0;
                  return (
                    <div key={entry.id} className={'fc-card' + (registered ? ' tier-' + tier : ' unregistered')}>
                      <div className="fc-card-top">
                        <div className="fc-sprite-box">
                          <img
                            src={itemSpriteUrl(entry.g, entry.n)}
                            alt={entry.name}
                            loading="lazy"
                            onError={e => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }}
                          />
                        </div>
                        <div className="fc-card-info">
                          <div className="fc-item-name" title={entry.name}>{entry.name}</div>
                          <div className="fc-item-meta">
                            <span className={'fc-tier-badge tier-' + (registered ? tier : 'none')}>
                              {registered ? tierLabel(tier) : t('collection.unregistered')}
                            </span>
                            <span className="fc-bonus-text">
                              {registered ? bonusPreview(entry, tier) : bonusPreview(entry, 0)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="fc-card-foot">
                        <span className="fc-max-tier">Máx: {tierLabel(entry.maxTier)}</span>
                        <span className="fc-no-match">{registered ? tierLabel(tier) : t('collection.unregistered')}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="fc-sets-grid">
                {setsList.map(s => (
                  <div key={s.id} className={'fc-set-card' + (s.complete ? ' complete' : '') + ' type-' + s.type}>
                    <div className="fc-set-head">
                      <strong>{s.name}</strong>
                      <span className={'fc-set-type type-' + s.type}>{s.type === 'ancient' ? 'Ancient' : 'Normal'}</span>
                    </div>
                    <div className="fc-set-progress">
                      <span>{s.done} / {s.total} peças</span>
                      <span className="fc-set-bonus">+{s.def} DEF · +{s.hp} HP</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </main>
        </div>

                {chooseOpen && (
          <div className="fc-choose">
            <strong>Escolha o item exato do inventário</strong>
            <div className="fc-choose-list">
              {Collection.listBagCandidates().map(c => (
                <button key={c.slot} type="button" className="fc-choose-item" onClick={() => { setChooseOpen(false); setWarnStep(false); setConfirmTarget({ entry: c.entry, match: c.match }); }}>
                  <img src={itemSpriteUrl(c.entry.g, c.entry.n)} alt={c.entry.name} />
                  <span>{c.entry.name} +{c.match.level}{c.match.isExcellent ? ' Exc' : ''}{c.match.isAncient ? ' Anc' : ''} - slot {c.slot} - {tierLabel(c.match.tier)}</span>
                </button>
              ))}
              {Collection.listBagCandidates().length === 0 && <span>Nenhum item registrável no inventário.</span>}
            </div>
          </div>
        )}

        <footer className="fc-footer">
          <span className={'fc-status' + (Collection.statusError ? ' error' : '')}>
            {Collection.statusText || t('collection.footerHint')}
          </span>
          <span className="fc-hotkey-hint">[N] Abrir/Fechar · /colecao</span>
        </footer>

        {confirmTarget && (
          <div className="fc-confirm-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setConfirmTarget(null); }}>
            <div className="fc-confirm-box">
              <h3>{t('collection.confirmTitle')}</h3>
              <div className="fc-confirm-item">
                <img src={itemSpriteUrl(confirmTarget.entry.g, confirmTarget.entry.n)} alt={confirmTarget.entry.name} />
                <div className="fc-confirm-item-info">
                  <strong>{confirmTarget.entry.name} +{confirmTarget.match.level}</strong>
                  <span>Slot {confirmTarget.match.slot} do inventÃ¡rio</span>
                  <span>{[confirmTarget.match.hasLuck ? 'Luck' : '', confirmTarget.match.hasSkill ? 'Skill' : '', confirmTarget.match.isExcellent ? 'Excellent' : '', confirmTarget.match.isAncient ? 'Ancient' : ''].filter(Boolean).join(', ') || 'Sem Luck, Skill, Excellent ou Ancient'}</span>
                  <span className="fc-confirm-tier">SerÃ¡ registrado como {tierLabel(confirmTarget.match.tier)}</span>
                </div>
              </div>
              <p>
                {t('collection.confirmBody', {
                  name: confirmTarget.entry.name,
                  tier: tierLabel(confirmTarget.match.tier),
                  slot: String(confirmTarget.match.slot),
                })}
              </p>
              <p className="fc-confirm-warn">{warnStep ? confirmTarget.match.warnText : 'Este item será CONSUMIDO. Confirmar?'}</p>
              <div className="fc-confirm-actions">
                <button type="button" className="fc-btn-subtle" onClick={() => setConfirmTarget(null)}>
                  {t('collection.cancel')}
                </button>
                <button
                  type="button"
                  className="fc-btn-danger"
                  onClick={() => {
                    if (confirmTarget.match.warn && !warnStep) {
                      setWarnStep(true);
                      return;
                    }
                    const slot = confirmTarget.match.slot;
                    const fp = confirmTarget.match.fingerprint;
                    setConfirmTarget(null);
                    setWarnStep(false);
                    Collection.registerSlot(slot, fp);
                  }}
                >
                  {warnStep ? 'Sim, consumir mesmo assim' : t('collection.confirmOk')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
