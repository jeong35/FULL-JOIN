// 소재 · 꾸밈 천 견본(11/29 은재 님 "꾸밈 소재 칸은 안에 들어가서 고르는 게 나을 것 같은데").
// 옷 추가 '더 자세히'의 소재 · 꾸밈 고르는 시트(ChoiceSheet)에서 이름 옆에 보이는 작은 네모 천.
// 옷 색으로 칠하고 천마다 결(면 = 가는 격자, 데님 = 사선 능직, 울 = 보풀 점 …)을 옅게 긋는다. 시안(소재_꾸밈_안 2안 견본)을 옮겼다.
// 데님 · 가죽 · 스웨이드는 옷 색을 안 골랐으면 그 천다운 색(청 · 갈색)으로.
import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, Line, Path, Rect } from 'react-native-svg';

import { mixHex } from '@/components/ClothPattern';
import { colors, fonts } from '@/theme';

const INK = '#2E292F';
const WHITE = '#FFFFFF';
export const SWATCH_NEUTRAL = '#C9B79A';

// 같은 천은 늘 같은 모양이게 씨앗을 정한 난수(mulberry32)
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const range = (from: number, to: number, step: number) => {
  const out: number[] = [];
  for (let v = from; v < to; v += step) out.push(v);
  return out;
};

/** 천 이름 → 견본 바탕색 · 결(16×16 좌표). */
function cloth(name: string, base: string, neutral: boolean): { fill: string; body: ReactElement[] } {
  let fill = base;
  const d = mixHex(base, INK, 0.4);
  const l = mixHex(base, WHITE, 0.5);
  switch (name) {
    case '면':
      return {
        fill,
        body: [
          ...range(1, 16, 2).map((y) => <Line key={`h${y}`} x1={0} y1={y} x2={16} y2={y} stroke={d} strokeWidth={0.25} opacity={0.5} />),
          ...range(1, 16, 2).map((x) => <Line key={`v${x}`} x1={x} y1={0} x2={x} y2={16} stroke={l} strokeWidth={0.25} opacity={0.6} />),
        ],
      };
    case '데님': {
      if (neutral) fill = '#5B79A6';
      const dl = mixHex(fill, WHITE, 0.45);
      return { fill, body: range(-16, 16, 2).map((x) => <Line key={x} x1={x} y1={0} x2={x + 16} y2={16} stroke={dl} strokeWidth={0.6} opacity={0.7} />) };
    }
    case '니트':
      return {
        fill,
        body: range(0, 16, 2).flatMap((x) =>
          range(1, 16, 2).map((y) => <Path key={`${x},${y}`} d={`M${x},${y} L${x + 1},${y + 1.6} L${x + 2},${y}`} fill="none" stroke={d} strokeWidth={0.4} />),
        ),
      };
    case '울': {
      const r = rng(3);
      return {
        fill,
        body: range(0, 60, 1).map((i) => <Circle key={i} cx={r() * 16} cy={r() * 16} r={0.3 + r() * 0.4} fill={d} opacity={0.35} />),
      };
    }
    case '캐시미어': {
      const r = rng(5);
      return {
        fill,
        body: [
          <Rect key="s" width={16} height={16} fill={l} opacity={0.25} />,
          ...range(0, 40, 1).map((i) => {
            const x = r() * 16;
            const y = r() * 16;
            return <Line key={i} x1={x} y1={y} x2={x + (r() * 2 - 1)} y2={y + 0.8} stroke={l} strokeWidth={0.25} opacity={0.8} />;
          }),
        ],
      };
    }
    case '린넨': {
      const r = rng(7);
      return {
        fill,
        body: [
          ...range(0, 13, 1).map((i) => {
            const y = i * 1.3;
            return <Line key={`h${i}`} x1={0} y1={y} x2={16} y2={y + (r() * 0.6 - 0.3)} stroke={d} strokeWidth={0.2 + r() * 0.4} opacity={0.45} />;
          }),
          ...range(0, 11, 1).map((i) => <Line key={`v${i}`} x1={i * 1.6} y1={0} x2={i * 1.6} y2={16} stroke={l} strokeWidth={0.3} opacity={0.6} />),
        ],
      };
    }
    case '기모':
      return {
        fill,
        body: [
          <Rect key="s" width={16} height={16} fill={l} opacity={0.35} />,
          ...range(0, 16, 1).flatMap((x) =>
            range(0, 16, 1)
              .filter((y) => (x * 7 + y * 3) % 5 === 0)
              .map((y) => <Circle key={`${x},${y}`} cx={x + 0.5 * (y % 2)} cy={y} r={0.35} fill={l} opacity={0.9} />),
          ),
        ],
      };
    case '코듀로이':
      return {
        fill,
        body: range(0, 16, 2).flatMap((x) => [
          <Rect key={`r${x}`} x={x} y={0} width={1.1} height={16} fill={d} opacity={0.35} />,
          <Line key={`l${x}`} x1={x + 1.5} y1={0} x2={x + 1.5} y2={16} stroke={l} strokeWidth={0.4} opacity={0.8} />,
        ]),
      };
    case '플리스':
      return {
        fill,
        body: range(0, 18, 2).flatMap((x) =>
          range(0, 18, 2).map((y) => (
            <Circle key={`${x},${y}`} cx={x + ((y / 2) % 2 ? 1 : 0)} cy={y} r={0.9} fill={l} stroke={d} strokeWidth={0.2} opacity={0.9} />
          )),
        ),
      };
    case '나일론':
      return {
        fill,
        body: [
          <Path key="a" d="M-2,10 L10,-2 L14,-2 L2,14 Z" fill={l} opacity={0.6} />,
          <Path key="b" d="M6,18 L18,6 L18,9 L9,18 Z" fill={l} opacity={0.4} />,
        ],
      };
    case '가죽': {
      if (neutral) fill = '#5A4034';
      return { fill, body: [<Ellipse key="g" cx={5} cy={4} rx={5} ry={2.2} fill={mixHex(fill, WHITE, 0.5)} opacity={0.55} transform="rotate(-20 5 4)" />] };
    }
    case '스웨이드': {
      if (neutral) fill = '#9C7356';
      const sd = mixHex(fill, '#000000', 0.3);
      const sl = mixHex(fill, WHITE, 0.3);
      const r = rng(9);
      return { fill, body: range(0, 30, 1).map((i) => <Circle key={i} cx={r() * 16} cy={r() * 16} r={0.6 + r()} fill={r() < 0.5 ? sd : sl} opacity={0.25} />) };
    }
    case '퍼': {
      const r = rng(11);
      return {
        fill,
        body: range(0, 90, 1).map((i) => {
          const x = r() * 18 - 1;
          const y = r() * 18 - 1;
          return <Path key={i} d={`M${x.toFixed(1)},${y.toFixed(1)} q0.6,1.2 ${(r() * 1.6 - 0.8).toFixed(1)},2.6`} fill="none" stroke={r() < 0.5 ? d : l} strokeWidth={0.35} opacity={0.7} />;
        }),
      };
    }
    case '레이스':
      return {
        fill,
        body: [
          ...range(2, 16, 4).flatMap((x) =>
            range(2, 16, 4).flatMap((y) => [
              <Circle key={`o${x},${y}`} cx={x} cy={y} r={1.4} fill="none" stroke={l} strokeWidth={0.4} />,
              <Circle key={`i${x},${y}`} cx={x} cy={y} r={0.4} fill={l} />,
            ]),
          ),
          ...range(0, 16, 4).flatMap((x) =>
            range(4, 16, 4).map((y) => <Path key={`w${x},${y}`} d={`M${x},${y} q1,-1 2,0 q1,1 2,0`} fill="none" stroke={l} strokeWidth={0.3} />),
          ),
        ],
      };
    case '시스루':
      return {
        fill: colors.background,
        body: [<Path key="t" d="M0,16 L16,0 L16,16 Z" fill="#E7DFF5" />, <Rect key="c" width={16} height={16} fill={base} opacity={0.45} />],
      };
    default:
      return { fill, body: [] };
  }
}

/** 천 견본 하나. base = 옷 색(없으면 neutral로 그 천다운 색). '기타'는 점선 칸에 '?'. */
export function MaterialSwatch({ name, base, neutral, size }: { name: string; base: string; neutral: boolean; size: number }) {
  if (name === '기타') {
    return (
      <View style={[styles.other, { width: size, height: size }]}>
        <Text style={styles.otherText}>?</Text>
      </View>
    );
  }
  const { fill, body } = cloth(name, base, neutral);
  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 16 16">
        <Rect width={16} height={16} fill={fill} />
        {body}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  // 연한 옷 색(아이보리 · 연핑크)에서도 견본 가장자리가 보이게 옅은 테두리
  wrap: { borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(36,27,51,0.08)' },
  other: { borderRadius: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.purpleLine, alignItems: 'center', justifyContent: 'center' },
  otherText: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPurple },
});
