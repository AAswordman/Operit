// 年度总结报告。六字用同一套笔锋和字面，保证在不带中文宋体的 WebView 中也能成行。
export const glyphs = [
  // 年
  ['M32 7Q26 25 8 40', 'M28 21L83 17', 'M24 42L78 38', 'M53 21L53 94', 'M29 43L28 65', 'M6 68L95 61'],
  // 度
  [
    'M46 5Q53 8 56 15',
    'M20 22L91 16',
    'M21 22Q24 73 6 92',
    'M27 39L94 34',
    'M42 26L43 50L70 47L72 25',
    'M30 61L78 56Q64 81 22 94',
    'M37 64Q58 84 94 88',
  ],
  // 总
  [
    'M27 7Q35 12 40 22',
    'M70 5Q64 15 56 24',
    'M23 27L24 52',
    'M24 28L78 23L76 49',
    'M25 49L76 45',
    'M18 64Q15 78 7 85',
    'M34 61Q28 89 43 89L67 88Q76 87 75 73',
    'M47 55Q54 60 58 69',
    'M79 58Q90 65 95 78',
  ],
  // 结
  [
    'M26 6L9 39L29 36',
    'M36 22L10 67L36 60',
    'M6 87L36 75',
    'M39 29L95 23',
    'M64 6L64 48',
    'M44 50L89 45',
    'M45 64L46 94',
    'M46 65L86 60L85 91',
    'M46 88L85 85',
  ],
  // 报
  [
    'M6 32L40 27',
    'M25 6L25 87Q25 97 12 87',
    'M5 64L40 46',
    'M48 16L47 95',
    'M48 17L87 12Q86 43 73 38L69 34',
    'M48 50L85 46Q81 77 54 92',
    'M55 53Q68 77 95 89',
  ],
  // 告
  [
    'M29 10Q23 29 11 40',
    'M24 27L83 22',
    'M51 5L51 48',
    'M5 51L94 45',
    'M23 63L24 94',
    'M24 64L78 59L77 91',
    'M24 89L77 85',
  ],
];

export function title(c: CanvasRenderingContext2D, y: number) {
  c.save();
  c.translate(47, y - 47);
  const gold = c.createLinearGradient(0, 0, 0, 100);
  gold.addColorStop(0, '#fff9e5');
  gold.addColorStop(0.64, '#ffe5ad');
  gold.addColorStop(1, '#f1af60');
  c.strokeStyle = c.fillStyle = gold;
  c.lineJoin = 'round';
  glyphs.forEach((lines, i) => {
    c.save();
    c.translate(i * 106, i % 2 === 0 ? 1 : -1);
    c.transform(1, 0, -0.052, 1, 3, 0);
    for (const line of lines) {
      const path = new Path2D(line);
      const horizontal = /^M(\d+) (\d+)L(\d+) (\d+)$/.exec(line);
      const bar = horizontal && Number(horizontal[3]) - Number(horizontal[1]) > 21;
      c.lineWidth = bar ? 4.1 : 5.6;
      c.stroke(path);
      if (bar) {
        const x = Number(horizontal[3]),
          z = Number(horizontal[4]);
        c.beginPath();
        c.moveTo(x - 11, z + 1);
        c.lineTo(x - 4, z - 5);
        c.lineTo(x + 4, z + 1.8);
        c.lineTo(x - 11, z + 2.8);
        c.fill();
      }
    }
    c.restore();
  });
  c.restore();
}
