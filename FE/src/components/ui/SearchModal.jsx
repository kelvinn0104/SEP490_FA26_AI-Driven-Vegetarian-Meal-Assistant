import { useEffect, useState } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { usersApi, categoriesApi, moderationApi, recipesApi, ingredientsApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { DialogLayer } from '../admin/AdminPrimitives';
import { NAV_ICONS, staffSections } from '../layout/Sidebar';
import { staffSearch } from '../../utils/staffInput';
import { normalizeModerationItem } from '../../utils/adminHelpers';

export function SearchModal({ isOpen, ...props }) {
  return isOpen ? <StaffSearch {...props} /> : null;
}

function StaffSearch({ onClose, onNavigate }) {
  const { isSuperAdmin, hasPermission } = useAuth();
  const pages = staffSections(isSuperAdmin, hasPermission).flatMap(section => section.items);
  const [query, setQuery] = useState('');
  const [records, setRecords] = useState({});
  const [failed, setFailed] = useState([]);
  const [highlight, setHighlight] = useState(0);
  const [started, setStarted] = useState(false);
  const match = staffSearch(query);
  const searching = Boolean(query.trim());
  const sources = {
    'content-moderation': () =>
      moderationApi.getPending().then((rows) =>
        (Array.isArray(rows) ? rows : [])
          .map(normalizeModerationItem)
          .filter((item) => !item.isUnlinkedRecipe)
      ),
    'recipe-management': recipesApi.getRecipes,
    'ingredient-management': ingredientsApi.getIngredients,
    'category-management': () => categoriesApi.getCategories('recipe'),
    'user-management': usersApi.getUsers,
  };
  const enabled = pages.filter(p => sources[p.id]);

  useEffect(() => {
    if (started || !searching) return;
    const timer = setTimeout(() => setStarted(true), 250);
    return () => clearTimeout(timer);
  }, [started, searching]);

  useEffect(() => {
    if (!started) return;
    let cancelled = false;
    for (const { id } of enabled) {
      sources[id]().then(rows => {
        if (!cancelled) setRecords(prev => ({ ...prev, [id]: rows }));
      }).catch(() => {
        if (!cancelled) setFailed(prev => [...prev, id]);
      });
    }
    return () => { cancelled = true; };
  }, [started, isSuperAdmin, hasPermission]);

  const results = pages.filter(p => match('', p.label));
  if (searching) {
    for (const page of enabled) {
      const rows = records[page.id] || [];
      for (const row of rows.filter(r => match(r.id, r.name, r.email, r.title, r.author, r.content, r.description)).slice(0, 5)) {
        const id = isSuperAdmin && page.id === 'user-management' && row.role === 'Mod' ? 'mod-management' : page.id;
        results.push({ id, itemId: row.id, label: row.title || row.name || row.email || '#' + row.id,
          detail: page.label + ' · #' + row.id });
      }
    }
  }
  const loading = searching && enabled.some(p => !records[p.id] && !failed.includes(p.id));
  const active = Math.min(highlight, results.length - 1);
  function select(entry) {
    if (!entry) return;
    onNavigate(entry.id, { itemId: entry.itemId });
    onClose();
  }
  function keyDown(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') select(results[active]);
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const next = Math.max(0, Math.min(results.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)));
    setHighlight(next);
    document.getElementById('staff-hit-' + next)?.scrollIntoView({ block: 'nearest' });
  }

  return (
    <DialogLayer label="Tìm nhanh" onClose={onClose} className="max-w-xl rounded-xl">
      <div className="flex min-h-0 w-full flex-col">
        <div className="flex items-center gap-3 border-b border-outline-variant p-4">
          <Search className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <input autoFocus role="combobox" aria-label="Tìm trang hoặc bản ghi" aria-expanded="true"
            aria-controls="staff-results" aria-activedescendant={active >= 0 ? 'staff-hit-' + active : undefined}
            placeholder="Tìm trang, tên hoặc #mã" value={query}
            className="min-w-0 flex-1 rounded-lg border border-outline-variant bg-surface px-3 py-2"
            onKeyDown={keyDown} onChange={e => { setQuery(e.target.value); setHighlight(0); document.getElementById('staff-results').scrollTop = 0; }} />
          <button aria-label="Đóng tìm nhanh" className="va-button" onClick={onClose}><X className="size-4" /></button>
        </div>
        <div role="listbox" id="staff-results" aria-label="Kết quả" className="max-h-[60dvh] overflow-y-auto p-2">
          {results.map((entry, i) => {
            const Icon = NAV_ICONS[entry.id];
            return (
              <div role="option" aria-selected={active === i} key={entry.id + ':' + entry.itemId}
                className="flex cursor-pointer items-center gap-3 rounded-lg p-3 text-sm hover:bg-surface-container-low aria-selected:bg-[var(--va-lime)]"
                id={'staff-hit-' + i} onClick={() => select(entry)}>
                <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{entry.label}</span>
                  {entry.detail && <span className="text-xs text-on-surface-variant">{entry.detail}</span>}
                </span>
                <ArrowUpRight className="size-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
              </div>
            );
          })}
        </div>
        <p role="status" className="border-t border-outline-variant px-4 py-3 text-xs text-on-surface-variant">
          {loading ? 'Đang tìm…' : !results.length ? 'Không có kết quả phù hợp.' : '↑ ↓ Chọn · Enter Mở · Esc Đóng'}
          {searching && failed.length > 0 && ' · Chưa tải được ' + enabled.filter(p => failed.includes(p.id)).map(p => p.label).join(', ')}
        </p>
      </div>
    </DialogLayer>
  );
}
