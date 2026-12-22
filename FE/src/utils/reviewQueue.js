export function screeningNote(item) {
  const note = item.flagReason?.trim();
  if (!note?.startsWith('Sàng lọc tự động:')) return '';
  const reason = note.slice('Sàng lọc tự động:'.length).trim();
  return reason.startsWith('chưa thấy dấu hiệu bất thường') ? '' : reason;
}

export function inReviewGroup(item, group) {
  switch (group) {
    case 'community': return !item.isUnlinkedRecipe;
    case 'catalog': return item.isUnlinkedRecipe;
    case 'attention': return Boolean(screeningNote(item));
    case 'media': return Boolean(item.mediaUrl);
    case 'all': return true;
    default: return item.type === group;
  }
}

export function publicationGaps(recipe) {
  const missing = [];
  if (!recipe.instructions?.trim()) missing.push('hướng dẫn');
  if (!(recipe.servings >= 1)) missing.push('khẩu phần');
  if (!recipe.ingredients?.length) missing.push('nguyên liệu');
  if (!(recipe.kcalPerServing > 0)) missing.push('năng lượng');
  return missing;
}
