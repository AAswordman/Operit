import type { SceneSpec, Surface } from '../deck/deck.ts';
import { EASE, play, popIn, shake } from '../motion/anim.ts';
import { el } from '../sketch/svg.ts';
import { sceneFrame, type FrameOptions } from '../ui/frame.ts';

interface InsightOptions extends FrameOptions {
  id: string;
  surface: Surface;
  prompt: string;
  cover(): SVGSVGElement;
  content(): HTMLElement;
}

/** 封面打开后才创建图表，翻回本页时保留用户选中的月份或星星。 */
export function insightScene(options: InsightOptions): SceneSpec {
  return {
    id: options.id,
    surface: options.surface,
    build(ctx) {
      const frame = sceneFrame(ctx, options);
      const opener = el('button', 'insight-cover tappable', [options.cover()]);
      opener.type = 'button';
      opener.setAttribute('aria-label', options.prompt);
      frame.stage.append(opener);
      ctx.prompt(options.prompt, 'tap');
      opener.addEventListener('click', async () => {
        ctx.haptic('tap');
        await play(opener, [
          { transform: 'scale(1)' },
          { transform: 'scale(.9) rotate(-4deg)', offset: 0.4 },
          { transform: 'scale(1.15)', opacity: 0 },
        ], { duration: 340, easing: EASE.out });
        const content = options.content();
        frame.stage.replaceChildren(content);
        await play(content, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'translateY(0)' }], {
          duration: 450, easing: EASE.outExpo,
        });
        ctx.reveal();
      }, { once: true });

      let entered = false;
      return {
        enter() {
          if (entered) return;
          entered = true;
          void frame.intro();
          void popIn(opener, 260);
        },
        leave() {},
        nudge() {
          if (opener.isConnected) void shake(opener, 4);
        },
      };
    },
  };
}
