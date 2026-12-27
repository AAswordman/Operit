import { bridge } from '../bridge.ts';
import { el } from '../sketch/svg.ts';

export function button(label: string, click: () => void, className = 'action') {
  const item = el('button', className, [label]);
  item.type = 'button';
  item.addEventListener('click', click);
  return item;
}

export function rows(items: [string, string][]) {
  const group = el('dl', 'readings');
  for (const [label, value] of items) group.append(el('dt', '', [label]), el('dd', '', [value]));
  return group;
}

export const note = (body: string) => el('p', 'note', [body]);
export const sub = (body: string) => el('h3', 'sub', [body]);

export function reader(root: HTMLElement) {
  const panel = el('dialog', 'reader');
  const body = el('div', 'reader-body');
  const title = el('h2');
  title.id = 'reader-heading';
  panel.setAttribute('aria-labelledby', title.id);
  const close = button('收起', () => panel.close(), 'reader-close');
  panel.append(el('header', 'reader-title', [title, close]), body);
  panel.addEventListener('click', (event) => {
    if (event.target !== panel) return;
    const rect = panel.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      panel.close();
  });
  root.append(panel);
  return {
    panel,
    show(name: string, ...content: HTMLElement[]) {
      title.textContent = name;
      body.replaceChildren(...content);
      body.scrollTop = 0;
      bridge.haptic('tap');
      if (!panel.open) panel.showModal();
    },
  };
}

export type Reader = ReturnType<typeof reader>;
