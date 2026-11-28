/**
 * custom-card-print.js
 * Content printer for "custom" cards: structured content only ({ title, text, items }).
 * Everything is inserted with createElement/textContent, so nothing in the JSON can execute.
 */

// ===== CONFIG (edit here) =====
export const CUSTOM_CARD_TYPE = 'custom';
const DEFAULT_TITLE = 'Custom Card';
const CLASS_TEXT = 'livedata-custom__text';
const CLASS_LIST = 'livedata-custom__list';
// ==============================

export function printCustomCardContent(card, { contentEl, setTitle }) {
  const content = card.content || {};
  setTitle(content.title || DEFAULT_TITLE);

  if (content.text) {
    const p = document.createElement('p');
    p.className = CLASS_TEXT;
    p.textContent = content.text;
    contentEl.appendChild(p);
  }
  if (Array.isArray(content.items) && content.items.length) {
    const ul = document.createElement('ul');
    ul.className = CLASS_LIST;
    for (const item of content.items) {
      const li = document.createElement('li');
      li.textContent = item;
      ul.appendChild(li);
    }
    contentEl.appendChild(ul);
  }
  return {}; // static content: no update/dispose needed
}
