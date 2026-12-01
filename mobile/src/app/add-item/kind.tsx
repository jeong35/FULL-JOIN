import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassView } from '@/components/GlassView';
import { CheckMark } from '@/components/Icons';
import { KindIcon } from '@/components/KindIcon';
import { DetailHeader, PrimaryButton, ProgressSteps, SegmentedControl } from '@/components/ui';
import { isSlot, KIND_GROUPS, kindLabel, SLOTS, type Kind, type Slot } from '@/data/catalog';
import { track } from '@/data/events';
import { markChatActionNavigation } from '@/data/chatActionTracking';
import { colors, fonts, glass, layout } from '@/theme';

// '옷 추가 ①' 부위·종류. 모양은 design/screens/20-add-item-1-kind.html을 따른다.
// 11/16: 종류를 묶음(티셔츠 · 슬리브리스, 바지, 스커트 …)으로 나눠 보여 준다(옷 추가 시안, 지그재그 기준).

const GRID_GAP = 10;
const GRID_COLUMNS = 3;
// 11/30 은재 님(액자 색 비교 뒤 A안): 각진 액자 대신 둥근 흰 카드 — 옷장의 흰 둥근 칸과 같은 모양. 다음 화면의 그림 칸(color-fit Tile)도 같이 둥글게.
const CARD_RADIUS = 16;
const CARD_IMAGE_RADIUS = 12;

export default function AddItemKindScreen() {
  // edit: 옷 고치기에서 종류를 바꾸러 온 경우(11/25) — 고르면 그 옷 고치기 화면으로 돌아간다.
  const params = useLocalSearchParams<{ slot?: string; edit?: string; action_id?: string; chat_action_type?: string }>();
  useEffect(() => {
    markChatActionNavigation(params.action_id, params.chat_action_type, 'wardrobe_add_kind');
  }, [params.action_id, params.chat_action_type]);
  const editId = typeof params.edit === 'string' ? params.edit : null;
  const initialSlot = isSlot(params.slot) ? params.slot : '상의';
  const [slot, setSlot] = useState<Slot>(initialSlot);
  const [kind, setKind] = useState<Kind | null>(null);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const cardWidth =
    (width - layout.screenPaddingX * 2 - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;
  const groups = KIND_GROUPS[slot];

  // 옷 추가를 시작한 횟수. 옷장 탭·준비 끝 화면·비교 결과의 '옷 추가' 어디서 와도 여기서 한 번 남긴다.
  useEffect(() => {
    track('wardrobe_add_start');
  }, []);

  function selectSlot(next: Slot) {
    if (next === slot) return;
    track('wardrobe_slot_select', { slot: next });
    setSlot(next);
    // 부위가 바뀌면 이전 부위에서 고른 종류는 무효.
    setKind(null);
  }

  function goNext() {
    if (kind === null) return;
    if (editId !== null) router.replace({ pathname: '/add-item/color-fit', params: { slot, kind, edit: editId } });
    else router.push({ pathname: '/add-item/color-fit', params: { slot, kind, action_id: params.action_id, chat_action_type: params.chat_action_type, from: params.action_id ? 'chat' : undefined } });
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <DetailHeader title="옷 추가" onBack={() => router.back()} />
      <ProgressSteps current={[0, 1]} />

      <SegmentedControl options={SLOTS} value={slot} onChange={selectSlot} style={styles.segment} evenGaps />

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.sectionTitle}>종류를 골라 주세요</Text>
        {groups.map((group) => (
          <View key={`${slot}-${group.title}`}>
            {groups.length > 1 && <Text style={styles.groupTitle}>{group.title}</Text>}
            <View style={styles.grid}>
              {group.kinds.map((k) => (
                <KindCard
                  key={`${slot}-${k}`}
                  name={k}
                  width={cardWidth}
                  selected={k === kind}
                  onPress={() => {
                    track('wardrobe_kind_select', { slot, kind: k });
                    setKind(k);
                  }}
                />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>

      {/* 시안의 아래 여백 24는 홈 인디케이터 자리까지 포함한 값이라, 둘 중 큰 쪽을 쓴다. */}
      <View style={[styles.footer, { paddingBottom: Math.max(24, insets.bottom) }]}>
        <PrimaryButton label="다음 — 색 · 핏 고르기" onPress={goNext} disabled={kind === null} />
      </View>
    </SafeAreaView>
  );
}

type KindCardProps = {
  name: Kind;
  width: number;
  selected: boolean;
  onPress: () => void;
};

function KindCard({ name, width, selected, onPress }: KindCardProps) {
  const content = (
    <>
      <View style={styles.cardImage}>
        <KindIcon kind={name} size={64} />
      </View>
      <Text style={[styles.cardName, selected && styles.cardNameSelected]} numberOfLines={1}>
        {kindLabel(name)}
      </Text>
    </>
  );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={kindLabel(name)}
      accessibilityState={{ selected }}
      style={{ width }}>
      {selected ? (
        <View style={styles.cardSelected}>
          {content}
          <View style={styles.cardCheck}>
            <CheckMark />
          </View>
        </View>
      ) : (
        <GlassView flat radius={CARD_RADIUS} style={styles.card}>
          {content}
        </GlassView>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  segment: {
    marginTop: 18,
    marginHorizontal: layout.screenPaddingX,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 12,
  },
  sectionTitle: {
    marginTop: 22,
    marginBottom: 12,
    marginHorizontal: 20,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  groupTitle: {
    marginTop: 6,
    marginBottom: 8,
    marginHorizontal: 20,
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textSecondary,
  },
  grid: {
    marginBottom: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
    paddingHorizontal: layout.screenPaddingX,
  },
  card: {
    padding: 8,
  },
  cardSelected: {
    padding: 7,
    borderRadius: CARD_RADIUS,
    borderWidth: 2,
    borderColor: colors.purpleStrong,
    backgroundColor: colors.white,
    boxShadow: glass.selectedCardShadow,
  },
  cardImage: {
    height: 72,
    borderRadius: CARD_IMAGE_RADIUS,
    backgroundColor: colors.photoPlaceholder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 종류 이름은 가운데(11/30).
  cardName: {
    textAlign: 'center',
    marginTop: 8,
    marginHorizontal: 2,
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.text,
  },
  cardNameSelected: {
    color: colors.textPurple,
  },
  cardCheck: {
    position: 'absolute',
    top: 4,
    right: 4,
  },
  footer: {
    paddingTop: 12,
    paddingHorizontal: layout.screenPaddingX,
  },
});
