import { daysBetween, groupDigits, localDate } from '../data/format.ts';
import type { ConversationInsights, DailyActivity } from '../data/types.ts';
import type { SceneSpec } from '../deck/deck.ts';
import { pen } from '../sketch/pen.ts';
import { el, svgEl, svgRoot } from '../sketch/svg.ts';
import { written } from '../ui/number.ts';
import { insightScene } from './insight.ts';

function cassette(): SVGSVGElement {
  const art = svgRoot(280, 210);
  art.append(
    pen.rect(24, 32, 238, 152, { seed: 4511, fill: 'ink', fillStyle: 'solid' }),
    pen.rect(18, 25, 238, 152, { seed: 4512, fill: 'lavender', fillStyle: 'solid' }),
    pen.rect(30, 37, 214, 88, { seed: 4513, fill: 'paper', fillStyle: 'solid' }),
    pen.line(47, 56, 224, 56, { seed: 4514, stroke: 'coral', strokeWidth: 4 }),
    pen.line(47, 65, 224, 65, { seed: 4515, stroke: 'yellow', strokeWidth: 4 }),
    pen.rect(66, 80, 142, 34, { seed: 4516, fill: 'ink', fillStyle: 'solid' }),
    pen.rect(108, 89, 58, 16, { seed: 4522, fill: 'mint', fillStyle: 'solid' }),
    pen.polygon([[57, 175], [69, 141], [205, 141], [217, 175]], { seed: 4517, fill: 'paper', fillStyle: 'solid' }),
  );
  for (const x of [85, 189]) {
    art.append(
      svgEl('circle', { cx: x, cy: 97, r: 12, fill: 'var(--paper)' }),
      pen.circle(x, 97, 12, { seed: 4519 + x, stroke: 'ink', strokeWidth: 3 }),
      pen.circle(x, 159, 8, { seed: 4520 + x, fill: 'ink' }),
    );
  }
  return art;
}

function reunion(days: DailyActivity[]): string | null {
  const dates = days.filter(day => day.messages > 0).map(day => localDate(day.date));
  let longest = 0;
  let text: string | null = null;
  for (let i = 1; i < dates.length; i++) {
    const pause = daysBetween(dates[i - 1], dates[i]) - 1;
    if (pause > longest) {
      longest = pause;
      text = `最久的一次，隔了 ${pause} 天。${dates[i].month} 月 ${dates[i].day} 日，我们又聊上了。`;
    }
  }
  return text;
}

export function conversationScene(insights: ConversationInsights, days: DailyActivity[], kicker: string): SceneSpec {
  return insightScene({
    id: 'conversation', surface: 'paper', kicker, seed: 4500,
    title: '藏在{{字里行间}}的你',
    prompt: '点一下，翻看对话里的回声', cover: cassette,
    content() {
      const { textMessages, characters, longest, questions, phrases } = insights;
      const count = written(groupDigits(characters), { seed: 4531, ink: 'lavender', size: 44, unit: '个字符' });
      count.show();
      const page = el('div', 'conversation-page', [
        el('div', 'lead', [`你发来的 ${groupDigits(textMessages)} 条文字，写了`]),
        count.el,
        el('div', 'conversation-facts', [
          el('span', '', [`最长一条 ${groupDigits(longest)} 个字符`]),
          el('span', '', [`有 ${groupDigits(questions)} 条带着问号`]),
        ]),
      ]);
      if (phrases.length > 0) {
        const quotes = el('div', 'echoes', [el('strong', '', ['反复出现的短句'])]);
        for (const phrase of phrases) {
          quotes.append(el('div', 'echo-line', [
            el('span', 'echo-bubble', [phrase.text]),
            el('span', 'caption', [`${groupDigits(phrase.count)} 次`]),
          ]));
        }
        page.append(quotes);
      }
      const note = reunion(days);
      if (note !== null) page.append(el('p', 'lead reunion-note', [note]));
      page.append(el('span', 'caption', ['只在本机分析你的文字，已剔除附件和引用。']));
      return page;
    },
  });
}
