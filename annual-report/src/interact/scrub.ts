import { clamp } from '../world/path.ts';

/** 点按仍交给原生按钮。横向划过相邻月份时才捕获指针，竖向滚动由浏览器处理。 */
export function scrub(row: HTMLElement, buttons: HTMLButtonElement[], choose: (index: number) => void): void {
  row.style.touchAction = 'pan-y';
  let start: { id: number; x: number; y: number } | null = null;
  let index = -1;
  buttons.forEach((button, i) => button.addEventListener('click', () => choose(i)));
  row.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) return;
    start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    index = -1;
  });
  row.addEventListener('pointermove', (event) => {
    if (start === null || start.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX - start.x);
    if (index < 0 && (dx < 5 || dx < Math.abs(event.clientY - start.y))) return;
    if (!row.hasPointerCapture(event.pointerId)) row.setPointerCapture(event.pointerId);
    const rect = row.getBoundingClientRect();
    const next = clamp(Math.floor((buttons.length * (event.clientX - rect.left)) / rect.width), 0, buttons.length - 1);
    if (index === next) return;
    index = next;
    if (!buttons[next].disabled) choose(next);
  });
  const release = () => {
    start = null;
  };
  row.addEventListener('pointerup', release);
  row.addEventListener('pointercancel', release);
  row.addEventListener('pointerleave', release);
}
