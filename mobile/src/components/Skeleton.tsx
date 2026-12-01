// 불러오는 중 자리 표시(11/30 은재 님 "로딩이 걸릴 경우 앞으로 나올 UI를 회색 처리하면서 보여 주는 거").
// 돌아가는 동그라미 대신, 곧 나올 화면 모양(옷 칸 · 사진 · 날씨 카드 · 룩 카드)을 회색 칸으로 먼저 그려
// 무엇이 나올지 바로 알 수 있게 한다. 회색 칸은 천천히 밝아졌다 흐려진다(기기 '동작 줄이기'를 켜면 멈춘 채).
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';

import { colors } from '@/theme';

// 흰 카드 위 · 보라 바탕 위 어디서나 보이는 옅은 회보라.
export const BONE = '#E2DFEA';
export const BONE_ON_CARD = '#ECE9F2';

/** 회색 칸 하나. 바깥의 <SkeletonPulse> 안에 두면 함께 깜박인다. */
export function Bone({ width, height, radius = 8, color = BONE, style }: {
  width: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[{ width, height, borderRadius: radius, backgroundColor: color }, style]} />;
}

/** 안에 든 회색 칸들을 한꺼번에 천천히 깜박이게 한다. 화면 읽기 프로그램에는 '불러오는 중'으로 읽힌다. */
export function SkeletonPulse({ children, style, label = '불러오는 중' }: { children: ReactNode; style?: StyleProp<ViewStyle>; label?: string }) {
  const [opacity] = useState(() => new Animated.Value(1));
  const [still, setStill] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => alive && setStill(on)).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.55, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, still]);
  return (
    <Animated.View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={[{ opacity }, style]}>
      {children}
    </Animated.View>
  );
}

/** 옷장 칸 자리(흰 둥근 칸 + 이름 · 색 줄, 가운데). */
export function ClosetTilesSkeleton({ tileWidth, count = 9, gap }: { tileWidth: number; count?: number; gap: number }) {
  return (
    <SkeletonPulse style={[styles.wrap, { columnGap: gap }]} label="옷장을 불러오는 중">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: tileWidth, alignItems: 'center' }}>
          <View style={[styles.tile, { width: tileWidth }]}>
            <Bone width={56} height={56} radius={16} color={BONE_ON_CARD} />
          </View>
          <View style={styles.tileBones}>
            <Bone width={tileWidth * 0.5} height={12} radius={6} />
            <Bone width={tileWidth * 0.66} height={10} radius={5} />
          </View>
        </View>
      ))}
    </SkeletonPulse>
  );
}

/** 홈 피드 사진 자리(두 줄, 사진마다 키가 조금씩 다르게). */
export function FeedSkeleton({ gap }: { gap: number }) {
  const ratios = [[0.75, 0.68, 0.8], [0.66, 0.8, 0.72]];
  return (
    <SkeletonPulse style={[styles.columns, { gap }]} label="사진을 불러오는 중">
      {ratios.map((column, c) => (
        <View key={c} style={[styles.column, { gap }]}>
          {column.map((ratio, i) => (
            <Bone key={i} width="100%" radius={0} style={{ aspectRatio: ratio }} />
          ))}
        </View>
      ))}
    </SkeletonPulse>
  );
}

/** 저장 사진 자리(세 줄 네모). */
export function ArchiveSkeleton({ gap, count = 9 }: { gap: number; count?: number }) {
  return (
    <SkeletonPulse style={[styles.columns, { gap }]} label="저장한 사진을 불러오는 중">
      {[0, 1, 2].map((c) => (
        <View key={c} style={[styles.column, { gap }]}>
          {Array.from({ length: Math.ceil(count / 3) }, (_, i) => (
            <Bone key={i} width="100%" radius={0} style={{ aspectRatio: 1 }} />
          ))}
        </View>
      ))}
    </SkeletonPulse>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 14,
  },
  tile: {
    height: 112,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 1px 2px rgba(31,28,38,0.03), 0 4px 14px rgba(31,28,38,0.04)',
  },
  tileBones: {
    marginTop: 10,
    gap: 6,
    alignItems: 'center',
  },
  columns: {
    flexDirection: 'row',
  },
  column: {
    flex: 1,
  },
});

