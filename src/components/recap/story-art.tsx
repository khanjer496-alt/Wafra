import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import type { BandPalette } from '@/constants/theme';

const ink = '#102720';
const sun = '#FFE13D';
const pink = '#FF82B1';
const lilac = '#BBA3FF';
const mint = '#66E8AD';
const paper = '#FFFAE8';
const green = '#135540';

export const storyColors = { ink, sun, pink, lilac, mint, paper, green };

const SPARK = 'M0 -26 Q2 -3 22 0 Q2 3 0 26 Q-2 3 -22 0 Q-2 -3 0 -26Z';
const FLOWER = Array.from({ length: 12 }, (_, i) => {
  const angle = i * Math.PI / 6;
  const point = (radius: number, a: number) => [radius * Math.cos(a), radius * Math.sin(a)].join(' ');
  return (i === 0 ? 'M85 0' : '') + ' Q' + point(126, angle + Math.PI / 12) + ' ' + point(85, angle + Math.PI / 6);
}).join('') + 'Z';

// The same coin travels from the Home ticket onto the opening poster.
export function YearCoin({ width }: { width: number }) {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    <Svg width={width} height={width * 0.76} viewBox="0 0 360 274">
      <G transform="translate(180 124) rotate(-14)" stroke={ink} strokeWidth={3.5} strokeLinejoin="round">
        {[ink, lilac, pink, mint].map((fill, i) =>
          <Path key={fill} d={FLOWER} fill={fill} transform={`translate(${(i - 3) * 11} ${(3 - i) * 10})`} />)}
        <Circle r={73} fill={green} />
        <Circle cy={-5} r={70} fill={mint} />
        <G fill={ink} strokeWidth={4}>
          <Ellipse cx={-22} cy={-18} rx={5.5} ry={15} />
          <Path d={SPARK} transform="translate(24 -20) scale(.85)" />
          <Path d="M-38 9 C-25 46 24 51 39 9 Q-1 23 -38 9Z" />
          <Path d="M-44 13 L-33 5 M33 5 L44 13" strokeLinecap="round" />
        </G>
        <Path d="M-17 31 Q0 20 17 31 Q0 42 -17 31Z" fill={pink} stroke="none" />
      </G>
      <G stroke={ink} strokeWidth={3} strokeLinejoin="round">
        <Path d={SPARK} transform="translate(57 55) rotate(-10) scale(1.28)" fill={paper} />
        <Path d={SPARK} transform="translate(306 178) rotate(14) scale(1.38)" fill={paper} />
        <Path d={SPARK} transform="translate(276 227) scale(.67)" fill={ink} />
        <Path d={SPARK} transform="translate(304 58) scale(.62)" fill={ink} />
        <Circle cx={37} cy={98} r={5} fill={pink} />
        <Circle cx={322} cy={128} r={6} fill={lilac} />
        <Path d="M36 191 L15 204 M45 211 L30 230 M62 223 L56 245 M257 35 L266 15 M274 43 L291 27"
          fill="none" strokeWidth={6} strokeLinecap="round" />
      </G>
    </Svg>
  </View>;
}

/** A fan of cards. No bank, number or payment network is drawn into the artwork. */
export function CardFan({ width }: { width: number }) {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    <Svg width={width} height={width * 0.59} viewBox="0 0 340 200">
      <G stroke={ink} strokeWidth={3.5}>
        <Rect x={65} y={34} width={224} height={134} rx={18} fill={mint} transform="rotate(13 177 101)" />
        <Rect x={53} y={32} width={224} height={134} rx={18} fill={pink} />
        <G transform="rotate(-10 158 102)">
          <Rect x={44} y={37} width={224} height={134} rx={18} fill={ink} />
          <Rect x={44} y={31} width={224} height={134} rx={18} fill={sun} />
          <Rect x={65} y={65} width={36} height={27} rx={6} fill={paper} />
          <Path d="M65 78 H101 M77 65 V92 M89 65 V92 M67 138 H110 M123 138 H160" />
          <Path d={SPARK} fill={green} transform="translate(212 95) scale(1.7)" />
        </G>
      </G>
    </Svg>
  </View>;
}

/** A different character for the monthly story, built from calendar pages. */
export function MonthCalendar({ width }: { width: number }) {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    <Svg width={width} height={width * 0.76} viewBox="0 0 360 274">
      <G stroke={ink} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round">
        <G transform="rotate(10 180 137)">
          <Rect x={70} y={54} rx={25} width={220} height={178} fill={ink} />
          <Rect x={70} y={45} rx={25} width={220} height={178} fill={mint} />
        </G>
        <G transform="rotate(-10 180 137)">
          <Rect x={70} y={54} rx={25} width={220} height={178} fill={ink} />
          <Rect x={70} y={44} rx={25} width={220} height={178} fill={paper} />
          <Path d="M70 99V69Q70 44 95 44H265Q290 44 290 69V99Z" fill={pink} />
          {[112,180,248].map(x => <Rect key={x} x={x-8} y={24} rx={8} width={16} height={50} fill={sun} />)}
          <Ellipse cx={151} cy={143} rx={5} ry={13} fill={ink} />
          <Path d="M193 144Q202 129 214 142 M150 173Q179 204 207 173" strokeWidth={8} fill="none" />
          <Path d={SPARK} transform="translate(106 161) scale(.7)" fill={sun} />
          <Path d={SPARK} transform="translate(249 161) scale(.7)" fill={sun} />
        </G>
        <Path d={SPARK} transform="translate(34 82)" fill={paper} />
        <Path d={SPARK} transform="translate(319 205) scale(1.25)" fill={sun} />
        <Path d="M302 60L318 36 M317 78L341 67 M43 191L20 207 M56 210L44 235" fill="none" strokeWidth={7} />
        <Circle cx={32} cy={145} r={6} fill={mint} />
        <Circle cx={325} cy={117} r={6} fill={pink} />
      </G>
    </Svg>
  </View>;
}

const grounds = { intro: sun, cover: green, where: mint, return: sun, category: pink, shift: paper,
  account: lilac, rhythm: ink, time: green, highlight: paper, final: sun };

export function storyPalette(base: BandPalette, scene: keyof typeof grounds, annual: boolean): BandPalette {
  const band = !annual && (scene === 'intro' || scene === 'final') ? lilac
    : !annual && scene === 'highlight' ? mint : grounds[scene];
  const dark = band === ink || band === green;
  return {
    ...base, band,
    onBand: dark ? paper : ink,
    onBandSecondary: dark ? '#D4EFDF' : '#274336',
    tile: dark ? '#FFFFFF18' : '#10272012',
    bandRule: dark ? '#FFFFFF42' : '#10272038',
    bandMark: dark ? '#74BB9C' : '#10272077',
    statusBar: dark ? 'light' : 'dark',
    accent: dark ? sun : green,
    onAccent: dark ? ink : paper,
  };
}
