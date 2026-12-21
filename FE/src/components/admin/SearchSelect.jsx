import { useId, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Search } from 'lucide-react';
import { staffSearch } from '../../utils/staffInput';

export function SearchSelect({ label, options, value, onChange, disabled, placeholder = 'Tìm và chọn…' }) {
  const list = useId();
  const input = useRef(null);
  const [query, setQuery] = useState(null);
  const [index, setIndex] = useState(0);
  const open = query !== null;
  const match = staffSearch(query);
  const selected = options.find(o => String(o.value) === String(value));
  const visible = options.filter(o => match(o.value, o.label));
  const active = Math.min(index, visible.length - 1);

  function choose(option) {
    if (!option) return;
    onChange(option.value);
    setQuery(null);
    input.current?.focus();
  }

  function update(text) {
    setIndex(0);
    setQuery(text);
    document.getElementById(list)?.scrollTo(0, 0);
  }

  function handleKey(event) {
    if (event.nativeEvent.isComposing) return;
    const { key } = event;
    if (key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setQuery(null);
    } else if (key === 'Enter') {
      event.preventDefault();
      if (open) choose(visible[active]);
      else update('');
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return update('');
      const next = Math.max(0, Math.min(visible.length - 1, active + (key === 'ArrowDown' ? 1 : -1)));
      setIndex(next);
      document.getElementById(list + '-' + next)?.scrollIntoView({ block: 'nearest' });
    }
  }

  return (
    <div className="va-picker" onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) setQuery(null);
    }}>
      <div className="relative">
        <input ref={input} role="combobox" aria-label={label} aria-expanded={open}
          aria-autocomplete="list" aria-controls={open ? list : undefined}
          aria-activedescendant={open && active >= 0 ? list + '-' + active : undefined}
          autoComplete="off" disabled={disabled} placeholder={open ? placeholder : 'Chọn ' + label.toLowerCase()}
          className="w-full rounded-lg border border-outline-variant bg-surface px-3 pr-9 text-sm h-10"
          value={open ? query : selected?.label ?? ''}
          onClick={() => { if (!open) update(''); }}
          onFocus={e => e.target.select()}
          onPointerDown={e => { if (!open && document.activeElement === input.current) e.currentTarget.select(); }}
          onChange={e => update(e.target.value)} onKeyDown={handleKey} />
        {open ? <Search aria-hidden="true" /> : <ChevronsUpDown aria-hidden="true" />}
      </div>
      {open && (
        <div role="listbox" id={list} aria-label={label} className="va-options">
          {!visible.length && <p role="status" className="p-3 text-sm">Không có kết quả</p>}
          {visible.map((opt, i) => (
            <div key={opt.value} role="option" id={list + '-' + i}
              aria-selected={selected === opt} data-active={active === i}
              onMouseDown={e => e.preventDefault()} onClick={() => choose(opt)}>
              {opt.label}
              {selected === opt && <Check aria-hidden="true" className="size-4 shrink-0" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
