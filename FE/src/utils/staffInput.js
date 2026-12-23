function fold(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd');
}

export function staffSearch(query) {
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  return (id, ...fields) => {
    if (!words.length) return true;
    const text = fold([id, ...fields].join(' '));
    return words.every(word => /^#[a-z]*-?\d+$/.test(word)
      ? fold(id) === word.slice(1)
      : text.includes(word));
  };
}

export function decimal(value) {
  const text = String(value ?? '').trim();
  return /^(?:\d+[.,]?\d*|[.,]\d+)$/.test(text) ? Number(text.replace(',', '.')) : NaN;
}

export function initialStaffSearch() {
  const id = new URLSearchParams(window.location.search).get('item');
  if (!id) return '';
  return /^[a-z]*-?\d+$/i.test(id) ? '#' + id : id;
}
