import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassView } from '@/components/GlassView';
import { HintBubble } from '@/components/HintBubble';
import { KindIcon } from '@/components/KindIcon';
import { ShopButtons } from '@/components/ShopButtons';
import { ItemIcon } from '@/components/WardrobeIcon';
import { BookmarkIcon } from '@/components/Icons';
import { BackButton, InfoBar, SmallWhiteButton } from '@/components/ui';
import { errorMessage, postItemDecision } from '@/data/api';
import { completeChatAction } from '@/data/chatActionTracking';
import { setPendingChatEntrySource } from '@/data/chatEntry';
import { kindLabel, type Kind } from '@/data/catalog';
import { track } from '@/data/events';
import { markHintDone, useHintOpen } from '@/data/hints';
import { resolveMatchReason } from '@/data/matchReasonCore';
import { buildOutfits, substitutesFor, type OutfitPiece, type OutfitSuggestion } from '@/data/outfits';
import { addToClosetFrom } from '@/data/purchase';
import { shoppingLinksFor } from '@/data/shopping';
import { heartStyleImage, unheartStyleImage, useHeart, useStyleImage, useWardrobe, type HeartState } from '@/data/store';
import type { GapStatus, HeartItem, HeartResult, ItemDecisionResult, Product, StyleImage, WardrobeItem } from '@/data/types';
import { colors, fonts, glass, layout } from '@/theme';

// 저장 후 결과(옷장 대조). 모양은 design/screens/14-save-result.html을 따른다.
// 결과는 서버(POST /style-images/{id}/heart)가 내 옷장과 갭 분석 규칙으로 맞춘 것이다.
// 그래서 '활용'은 옷장에 실제로 있는 옷일 때만 나온다(AGENTS.md 절대 규칙 5).

const PHOTO_HEIGHT = 280;
const SHEET_TOP = 236;

export default function SaveResultScreen() {
  const { id, action_id, chat_action_type } = useLocalSearchParams<{ id?: string; action_id?: string; chat_action_type?: string }>();
  const imageId = typeof id === 'string' ? id : undefined;
  const image = useStyleImage(imageId);
  const heart = useHeart(imageId);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  // 이 화면 주소로 바로 들어와(새로고침 등) 결과가 없으면 서버에 다시 맞춰 달라고 한다.
  const comparisonStartedAt = useRef<number | null>(null);
  useEffect(() => {
    if (imageId !== undefined && heart === undefined && !removing) {
      comparisonStartedAt.current = Date.now();
      track('comparison_reopened', { style_image_id: imageId });
      void heartStyleImage(imageId);
    }
  }, [imageId, heart, removing]);

  useEffect(() => {
    if (imageId === undefined || comparisonStartedAt.current === null) return;
    if (heart?.status === 'ready') {
      track('comparison_done', { style_image_id: imageId, latency_ms: Date.now() - comparisonStartedAt.current });
      comparisonStartedAt.current = null;
    } else if (heart?.status === 'error') {
      track('comparison_failed', {
        style_image_id: imageId,
        latency_ms: Date.now() - comparisonStartedAt.current,
        error_code: heart.error,
      });
      track('error_shown', { screen: 'result', error_code: heart.error });
      comparisonStartedAt.current = null;
    }
  }, [imageId, heart]);

  useEffect(() => {
    if (heart?.status === 'ready') completeChatAction(action_id, chat_action_type, 'result');
  }, [action_id, chat_action_type, heart?.status]);

  if (imageId === undefined) {
    return (
      <View style={[styles.container, styles.invalid]}>
        <Text style={styles.invalidText}>사진을 찾을 수 없어요.</Text>
        <SmallWhiteButton label="돌아가기" onPress={() => router.back()} />
      </View>
    );
  }

  async function removeHeart() {
    if (imageId === undefined || removing) return;
    setRemoving(true);
    setRemoveError(null);
    try {
      await unheartStyleImage(imageId);
      router.back();
    } catch (error) {
      const message = errorMessage(error);
      track('error_shown', { screen: 'result', error_code: message });
      setRemoveError(message);
      setRemoving(false);
    }
  }

  return (
    <SaveResult
      id={imageId}
      image={image}
      heart={heart}
      removing={removing}
      removeError={removeError}
      onRemove={removeHeart}
    />
  );
}

// 비슷함은 사용자가 활용/구매를 고르는 정보 상태다(AGENTS.md 2절).
type SimilarChoice = '활용' | '구매';
const SIMILAR_OPTIONS: { value: SimilarChoice; label: string }[] = [
  { value: '활용', label: '가진 걸로 입기' },
  { value: '구매', label: '새로 찾기' },
];

// 서버가 아이템 정보(종류·색·핏)를 같이 준 아이템만 카드로 그릴 수 있다.
type ShownItem = HeartItem & { kind: Kind };
function hasKind(item: HeartItem): item is ShownItem {
  return item.kind !== undefined;
}

function SaveResult({
  id,
  image,
  heart,
  removing,
  removeError,
  onRemove,
}: {
  id: string;
  image: StyleImage | undefined;
  heart: HeartState | undefined;
  removing: boolean;
  removeError: string | null;
  onRemove: () => void;
}) {
  const insets = useSafeAreaInsets();
  const result = heart?.result ?? null;

  return (
    <View style={styles.container}>
      <View style={[styles.photo, { height: PHOTO_HEIGHT + insets.top }]}>
        {image !== undefined && (
          <Image
            source={{ uri: image.thumbnail_url, cacheKey: image.id }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
            accessibilityLabel={`저장한 ${image.style.join('·')} 스타일 사진`}
          />
        )}
        <BackButton
          onPress={() => router.back()}
          size={44}
          style={[styles.photoButton, { top: insets.top + 20, left: layout.screenPaddingX }]}
        />
        <Pressable
          onPress={onRemove}
          disabled={removing}
          style={[styles.photoButton, { top: insets.top + 20, right: layout.screenPaddingX }]}
          accessibilityRole="button"
          accessibilityLabel="저장 취소"
          accessibilityState={{ busy: removing, disabled: removing }}>
          <GlassView radius={13} style={styles.savedButton}>
            {removing ? (
              <ActivityIndicator size="small" color={colors.textPurple} />
            ) : (
              <BookmarkIcon color={colors.textPurple} size={18} filled />
            )}
          </GlassView>
        </Pressable>
        {removeError !== null && (
          <Text style={[styles.removeError, { top: insets.top + 70 }]}>{removeError}</Text>
        )}
      </View>

      <View style={[styles.sheet, { top: SHEET_TOP + insets.top }]}>
        <View style={styles.handle} />
        {result !== null ? (
          <ResultBody key={id} imageId={id} result={result} />
        ) : heart?.status === 'error' ? (
          <View style={styles.center}>
            <Text style={styles.centerText}>{heart.error}</Text>
            <SmallWhiteButton label="다시 시도" onPress={() => heartStyleImage(id)} />
          </View>
        ) : (
          <View style={styles.center}>
            <ActivityIndicator color={colors.textPurple} />
            <Text style={styles.centerText}>내 옷장과 맞춰 보는 중이에요</Text>
          </View>
        )}
      </View>
    </View>
  );
}

function ResultBody({ imageId, result }: { imageId: string; result: HeartResult }) {
  const wardrobe = useWardrobe();
  const [choices, setChoices] = useState<Record<string, SimilarChoice>>({});
  const [decisions, setDecisions] = useState<Record<string, ItemDecisionResult>>({});
  const [pendingItems, setPendingItems] = useState<Record<string, boolean>>({});
  const [decisionErrors, setDecisionErrors] = useState<Record<string, string>>({});
  const viewedGapItems = useRef(new Set<string>());
  const viewedOutfits = useRef(new Set<string>());
  const resultDepths = useRef(new Set<number>());
  const outfitSectionViewed = useRef(false);

  const items = result.items.filter(hasKind);
  const missingInfo = result.items.length > 0 && items.length === 0;
  const wardrobeEmpty = result.message !== undefined;

  // 쇼핑 링크는 아이템마다 단다 — 사진 속 실제 상품 링크(있을 때)를 먼저, 그다음 무신사·에이블리·지그재그 검색.
  // 앞으로 사진 속 모든 아이템에 상품 링크가 붙어도 같은 방식으로 늘어난다(SPEC 4절 쇼핑몰 상품 정보 저장).

  // 코디 조합(AC11): 사진 구성을 부위별로 내 옷장 옷으로 채우고, 없는 자리는 가까운 종류의 내 옷으로 대신한다.
  // 비슷함에서 '새로 찾기'를 고르면 그 자리는 '필요'가 된다. 필요한 자리에는 무신사·에이블리·지그재그 링크를 단다.
  const outfits = wardrobeEmpty ? [] : buildOutfits(items, wardrobe, choices);
  // 활용·필요만 있으면 코디가 위 목록과 같은 내용이라, 비슷함·대체 옷이 들어간 코디가 있을 때만 보여 준다(11/10 팀 결정).
  const showOutfits = outfits.some((outfit) =>
    outfit.pieces.some((piece) => piece.type === 'owned' && (piece.similar || piece.substitute)));
  const linksFor = (item: HeartItem): Product[] => shoppingLinksFor(
    item,
    decisions[item.item_id]?.products ?? result.products.filter((candidate) => candidate.item_id === item.item_id),
  );

  // 비교 결과까지 온 횟수(도달)와 판정 구성을 사진마다 한 번 남긴다(docs/EVENTS.md).
  const trackedImage = useRef<string | null>(null);
  useEffect(() => {
    if (trackedImage.current === imageId) return;
    trackedImage.current = imageId;
    // 비교 결과까지 왔으니 그 앞 단계 말풍선(사진 저장하기·비교하기)은 더 띄우지 않는다.
    markHintDone('save_compare');
    markHintDone('archive_open');
    const count = (test: (item: ShownItem) => boolean) => items.filter(test).length;
    track('result_view', {
      style_image_id: imageId,
      items: items.length,
      use: count((item) => item.gap_status === '활용'),
      similar: count((item) => item.gap_status === '비슷함'),
      substitute: count((item) => item.gap_status === '구매' && substitutesFor(item, wardrobe).length > 0),
      need: count((item) => item.gap_status === '구매' && substitutesFor(item, wardrobe).length === 0),
      wardrobe_empty: wardrobeEmpty,
      wardrobe_size: wardrobe.length,
      outfits: showOutfits ? outfits.length : 0,
    });
    if (wardrobeEmpty) track('comparison_empty_wardrobe', { style_image_id: imageId });
  });

  // 다음 할 일 말풍선: 결과를 끝까지 보면 이 사진으로 챗봇에 물어보기.
  const chatHintOpen = useHintOpen('result_chat');

  const choose = async (itemId: string, value: SimilarChoice) => {
    const previousChoice = choices[itemId];
    setChoices((current) => ({ ...current, [itemId]: value }));
    setPendingItems((current) => ({ ...current, [itemId]: true }));
    setDecisionErrors((current) => ({ ...current, [itemId]: '' }));
    try {
      const decision = await postItemDecision(imageId, itemId, value);
      setDecisions((current) => ({ ...current, [itemId]: decision }));
    } catch (error) {
      setChoices((current) => {
        if (previousChoice !== undefined) return { ...current, [itemId]: previousChoice };
        const next = { ...current };
        delete next[itemId];
        return next;
      });
      const message = errorMessage(error);
      track('error_shown', { screen: 'result', error_code: message });
      setDecisionErrors((current) => ({ ...current, [itemId]: message }));
    } finally {
      setPendingItems((current) => {
        const next = { ...current };
        delete next[itemId];
        return next;
      });
    }
  };

  return (
    <>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        scrollEventThrottle={64}
        onScroll={(event) => {
          const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
          const depth = Math.min(100, Math.round(((contentOffset.y + layoutMeasurement.height) / Math.max(contentSize.height, 1)) * 100));
          for (const threshold of [25, 50, 75, 100]) {
            if (depth >= threshold && !resultDepths.current.has(threshold)) {
              resultDepths.current.add(threshold);
              track('result_scroll', { style_image_id: imageId, depth_percent: threshold });
            }
          }
        }}>
        <InfoBar style={styles.savedBar}>
          <BookmarkIcon color={colors.textPurple} size={15} filled />
          <Text style={styles.savedBarText}>저장 탭의 모든 저장에 담았어요</Text>
        </InfoBar>

        <Text style={styles.title} accessibilityRole="header">
          {missingInfo ? '아이템 정보를 불러오지 못했어요' : `아이템 ${items.length}개를 찾았어요`}
        </Text>
        <Text style={styles.subtitle}>{wardrobeEmpty ? result.message : '내 옷장과 맞춰 봤어요'}</Text>

        {wardrobeEmpty && (
          <InfoBar
            style={styles.emptyBar}
            right={
              <SmallWhiteButton
                label="옷 추가"
                onPress={() => {
                  track('wardrobe_return_click', { reason: 'empty_wardrobe', style_image_id: imageId });
                  router.push('/add-item/kind');
                }}
              />
            }>
            <Text style={styles.emptyBarText}>가진 옷을 넣으면 활용·필요를 알려 드려요</Text>
          </InfoBar>
        )}

        <View style={styles.list}>
          {items.map((item, index) => (
            <View
              key={item.item_id}
              onLayout={() => {
                if (viewedGapItems.current.has(item.item_id)) return;
                viewedGapItems.current.add(item.item_id);
                track('gap_item_impression', {
                  style_image_id: imageId,
                  item_id: item.item_id,
                  gap_status: item.gap_status ?? 'unknown',
                });
              }}>
            <ResultCard
              item={item}
              wardrobe={wardrobe}
              thumbColor={index % 2 === 0 ? colors.line : '#E4E1EC'}
              choice={choices[item.item_id] ?? null}
              decision={decisions[item.item_id] ?? null}
              links={item.gap_status === null || item.gap_status === '구매' || choices[item.item_id] === '구매' ? linksFor(item) : []}
              substitutes={substitutesFor(item, wardrobe)}
              pending={pendingItems[item.item_id] === true}
              error={decisionErrors[item.item_id] || null}
              // '대체'는 화면에서만 고른다(서버 판정은 구매 그대로). 고르면 아래 코디만 바뀐다.
              onChoose={(value) => {
                track('item_choice', {
                  style_image_id: imageId,
                  item_id: item.item_id,
                  kind: item.kind,
                  status: item.gap_status === '구매' ? 'substitute' : 'similar',
                  choice: value === '활용' ? 'use' : 'find',
                });
                if (item.gap_status === '구매') setChoices((current) => ({ ...current, [item.item_id]: value }));
                else void choose(item.item_id, value);
              }}
            />
            </View>
          ))}
        </View>

        {showOutfits && (
          <View
            onLayout={() => {
              if (outfitSectionViewed.current) return;
              outfitSectionViewed.current = true;
              track('outfit_section_view', { style_image_id: imageId, outfit_count: outfits.length });
            }}>
            <OutfitSection
              outfits={outfits}
              linksFor={linksFor}
              onView={(outfitId) => {
                if (viewedOutfits.current.has(outfitId)) return;
                viewedOutfits.current.add(outfitId);
                track('outfit_view', { style_image_id: imageId, outfit_id: outfitId });
              }}
            />
          </View>
        )}

        {!wardrobeEmpty && items.length > 0 && chatHintOpen && (
          <HintBubble
            id="result_chat"
            text="더 궁금한 건 챗봇에게 이 사진으로 물어볼 수 있어요"
            actionLabel="챗봇에 물어보기"
            tail="none"
            onPress={() => {
              setPendingChatEntrySource('comparison');
              router.push({ pathname: '/chat', params: { image: imageId } });
            }}
            style={styles.hint}
          />
        )}

        {result.shop ? <Text style={styles.note}>사진 출처: {result.shop}</Text> : null}
      </ScrollView>
    </>
  );
}

function describe(item: ShownItem, wardrobe: readonly WardrobeItem[], substituteKinds: readonly string[] = []): string {
  const parts = [
    item.brand_source !== '없음' ? item.brand : null,
    item.color ?? null,
  ].filter((part): part is string => typeof part === 'string' && part.length > 0);
  const prefix = parts.length === 0 ? '' : `${parts.join(' · ')} · `;
  switch (item.gap_status) {
    case '활용':
      return `${prefix}옷장에 같은 색 있음`;
    case '구매':
      if (substituteKinds.length > 0) return `${prefix}가진 ${withRo(substituteKinds.join('·'))} 대체 가능`;
      return `${prefix}${missingReason(item, wardrobe)}`;
    case '비슷함': {
      const matched = wardrobe.filter((w) => item.wardrobe_item_ids.includes(w.id));
      const matchedColors = [...new Set(matched.map((w) => w.color))].join('·');
      return matchedColors === '' ? `${prefix}옷장에 비슷한 옷 있음` : `${prefix}옷장에 ${matchedColors} 있음`;
    }
    default:
      return parts.join(' · ');
  }
}

function ResultCard({
  item,
  wardrobe,
  thumbColor,
  choice,
  decision,
  links,
  substitutes,
  pending,
  error,
  onChoose,
}: {
  item: ShownItem;
  wardrobe: readonly WardrobeItem[];
  thumbColor: string;
  choice: SimilarChoice | null;
  decision: ItemDecisionResult | null;
  links: Product[];
  substitutes: WardrobeItem[];
  pending: boolean;
  error: string | null;
  onChoose: (value: SimilarChoice) => void;
}) {
  const fit = item.visual_fit ?? null;
  const name = fit === null ? kindLabel(item.kind) : `${kindLabel(item.kind)} (${fit})`;
  const hasSubstitute = item.gap_status === '구매' && substitutes.length > 0;
  const fallbackReason = describe(
    item,
    wardrobe,
    [...new Set(substitutes.map((substitute) => kindLabel(substitute.kind)))],
  );
  const matchReason = resolveMatchReason(item, wardrobe, fallbackReason);
  return (
    <GlassView radius={16} style={styles.card}>
      <View style={styles.cardRow}>
        <View style={[styles.thumb, { backgroundColor: thumbColor }]}>
          <KindIcon kind={item.kind} color={item.color ?? null} fit={fit} size={40} />
        </View>
        <View style={styles.cardText}>
          <Text style={styles.cardName} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.cardMeta}>{matchReason.text}</Text>
        </View>
        {item.gap_status !== null && <GapTag status={item.gap_status} substitute={hasSubstitute} />}
      </View>

      {/* 필요한 옷, 그리고 옷장이 비어 비교하지 못한 옷(AC12)에는 쇼핑 링크를 바로 단다. */}
      {(item.gap_status === null || (item.gap_status === '구매' && !hasSubstitute)) && (
        <View style={styles.needBox}>
          <ShopLinks item={item} links={links} place="list" />
        </View>
      )}

      {(item.gap_status === '비슷함' || hasSubstitute) && (
        <>
          <Text style={styles.choiceGuide}>
            {hasSubstitute
              ? '가진 옷으로 대체할지, 새 상품을 찾을지 선택해 주세요.'
              : '비슷한 옷을 활용할지, 새 상품을 찾을지 선택해 주세요.'}
          </Text>
          <View style={styles.choice}>
            {SIMILAR_OPTIONS.map((option) => {
              const selected = option.value === choice;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => onChoose(option.value)}
                  disabled={pending}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: pending }}
                  style={[styles.choiceItem, selected && styles.choiceItemSelected]}>
                  {pending && selected ? (
                    <ActivityIndicator size="small" color={colors.textPurple} />
                  ) : (
                    <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{option.label}</Text>
                  )}
                </Pressable>
              );
            })}
          </View>
          {!hasSubstitute && decision !== null && !pending && (
            <DecisionOutcome item={item} decision={decision} wardrobe={wardrobe} links={links} />
          )}
          {hasSubstitute && choice === '활용' && (
            <View style={styles.decisionOutcome}>
              <Text style={styles.decisionTitle}>이 옷으로 입을 수 있어요</Text>
              <Text style={styles.decisionText}>{substitutes.map(wardrobeLabel).join(', ')}</Text>
            </View>
          )}
          {hasSubstitute && choice === '구매' && (
            <View style={styles.decisionOutcome}>
              <Text style={styles.decisionTitle}>비슷한 상품을 찾아볼게요</Text>
              <ShopLinks item={item} links={links} place="list" />
            </View>
          )}
        </>
      )}
      {error !== null && <Text style={styles.choiceError}>{error}</Text>}
      {/* 11/24 팀 결정 16번: 사진 속 옷을 이미 갖고 있거나 샀으면 바로 내 옷장에 넣는다(종류·색·핏 미리 채움).
          11/26: 맨 아래 따로 한 줄이던 버튼을 옷 그림 바로 밑(비어 있던 왼쪽 칸)으로 — 그림 칸과 같은 너비·모서리의 '+ 옷장'.
          같은 옷이 있는 '활용' 카드에는 없음. */}
      {item.gap_status !== '활용' && (
        <Pressable
          onPress={() => {
            track('wardrobe_add_start', { source: 'saved_photo', kind: item.kind });
            addToClosetFrom(item, 'photo');
          }}
          accessibilityRole="button"
          accessibilityLabel={`${kindLabel(item.kind)} 내 옷장에 넣기`}
          hitSlop={6}
          style={styles.ownIt}>
          <Text style={styles.ownItText} numberOfLines={1}>+ 옷장</Text>
        </Pressable>
      )}
    </GlassView>
  );
}

// '필요'한 옷의 쇼핑 링크. 검색어는 옷마다 다르다(색 + 핏 + 종류, parse_query.md 쇼핑 검색어 규칙).
// 11/25: 무신사·에이블리·지그재그 세 버튼을 같은 크기로 한 줄에(한 번 누르면 바로 간다).
// place: 아이템 목록('list')인지 코디 카드('outfit')인지 — 어느 자리 링크를 누르는지 보려고 기록에 남긴다.
function ShopLinks({ item, links, place, title }: { item: ShownItem; links: Product[]; place: 'list' | 'outfit'; title?: string }) {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return (
    <ShopButtons
      target={item}
      links={links}
      title={title ?? `비슷한 ${kindLabel(item.kind)} 찾기`}
      place={place}
      styleImageId={typeof id === 'string' ? id : null}
    />
  );
}

// 조사: 받침이 없거나 ㄹ 받침이면 '로', 아니면 '으로' / 받침이 있으면 '을', 없으면 '를'.
// '필요'인 이유를 한 줄로: 같은 종류가 아예 없는지, 종류는 있는데 색이 다른지(동료 피드백 11/17).
// 판정은 서버가 한 그대로 두고, 이미 받아 둔 옷장으로 설명만 만든다.
function missingReason(item: ShownItem, wardrobe: readonly WardrobeItem[]): string {
  const sameKind = wardrobe.filter((w) => w.kind === item.kind);
  if (sameKind.length === 0) return `옷장에 비교할 ${kindLabel(item.kind)} 후보가 없어요`;
  const ownedColors = [...new Set(sameKind.map((w) => w.color))].join('·');
  return `${withEunNeun(item.kind)} 있지만 색이 달라요 (가진 색: ${ownedColors})`;
}

function finalConsonant(word: string): number | null {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code < 0 || code > 11171 ? null : code % 28;
}

function withRo(word: string): string {
  const final = finalConsonant(word);
  return final === null || final === 0 || final === 8 ? `${word}로` : `${word}으로`;
}

function withEunNeun(word: string): string {
  const final = finalConsonant(word);
  return final === null || final === 0 ? `${word}는` : `${word}은`;
}

function withEulReul(word: string): string {
  const final = finalConsonant(word);
  return final === null || final === 0 ? `${word}를` : `${word}을`;
}

function wardrobeLabel(item: WardrobeItem): string {
  return [item.color, item.visual_fit, kindLabel(item.kind)].filter(Boolean).join(' · ');
}

function DecisionOutcome({
  item,
  decision,
  wardrobe,
  links,
}: {
  item: ShownItem;
  decision: ItemDecisionResult;
  wardrobe: readonly WardrobeItem[];
  links: Product[];
}) {
  if (decision.decision === '활용') {
    const matched = decision.outfits.flatMap((outfit) => outfit.wardrobe_item_ids)
      .map((id) => wardrobe.find((item) => item.id === id))
      .filter((item): item is WardrobeItem => item !== undefined);
    const labels = matched.map(wardrobeLabel);
    return (
      <View style={styles.decisionOutcome}>
        <Text style={styles.decisionTitle}>이 옷으로 입을 수 있어요</Text>
        <Text style={styles.decisionText}>{labels.join(', ') || '옷장에 등록된 비슷한 옷을 활용해요.'}</Text>
      </View>
    );
  }
  return (
    <View style={styles.decisionOutcome}>
      <Text style={styles.decisionTitle}>비슷한 상품을 찾아볼게요</Text>
      <ShopLinks item={item} links={links} place="list" />
    </View>
  );
}

// 코디 조합. 한 벌은 사진 속 옷 순서(아우터·상의·원피스·하의·신발·가방)대로 놓는다.
function OutfitSection({
  outfits,
  linksFor,
  onView,
}: {
  outfits: OutfitSuggestion[];
  linksFor: (item: ShownItem) => Product[];
  onView: (outfitId: string) => void;
}) {
  return (
    <View style={styles.outfitSection}>
      <Text style={styles.sectionTitle} accessibilityRole="header">내 옷장으로 입어 보기</Text>
      <Text style={styles.sectionSub}>사진처럼 입을 수 있게 비슷한 옷까지 넣어 맞춰 봤어요</Text>
      {outfits.map((outfit, index) => (
        <View key={outfit.id} onLayout={() => onView(outfit.id)}>
          <OutfitCard index={index} outfit={outfit} linksFor={linksFor} />
        </View>
      ))}
    </View>
  );
}

function OutfitCard({
  index,
  outfit,
  linksFor,
}: {
  index: number;
  outfit: OutfitSuggestion;
  linksFor: (item: ShownItem) => Product[];
}) {
  const owned = outfit.pieces.filter((piece): piece is Extract<OutfitPiece, { type: 'owned' }> => piece.type === 'owned');
  const substitutes = owned.filter((piece) => piece.substitute);
  const missing = outfit.pieces.filter((piece) => piece.type === 'missing');
  return (
    <GlassView radius={16} style={styles.outfitCard}>
      <View style={styles.outfitHead}>
        <Text style={styles.outfitTitle}>코디 {index + 1}</Text>
        <Text style={styles.outfitCount}>
          내 옷 {owned.length}벌{substitutes.length > 0 ? `(대체 ${substitutes.length})` : ''}
          {missing.length > 0 ? ` · 필요 ${missing.length}벌` : ''}
        </Text>
      </View>
      <View style={styles.pieces}>
        {outfit.pieces.map((piece) => (
          <OutfitPieceView key={piece.item.item_id} piece={piece} />
        ))}
      </View>
      {(substitutes.length > 0 || missing.length > 0) && (
        <View style={styles.outfitNotes}>
          {substitutes.map((piece) => (
            <Text key={piece.item.item_id} style={styles.outfitNote}>
              사진 속 {withEulReul(piece.item.kind !== undefined ? kindLabel(piece.item.kind) : '옷')} 내 {piece.wardrobeItem.color} {withRo(kindLabel(piece.wardrobeItem.kind))} 대체
            </Text>
          ))}
          {missing.map((piece) => hasKind(piece.item) && (
            <View key={piece.item.item_id} style={styles.needRow}>
              <ShopLinks
                item={piece.item}
                links={linksFor(piece.item)}
                place="outfit"
                title={`${[piece.item.color, piece.item.kind !== undefined ? kindLabel(piece.item.kind) : null].filter(Boolean).join(' ')} 찾기`}
              />
            </View>
          ))}
        </View>
      )}
    </GlassView>
  );
}

function OutfitPieceView({ piece }: { piece: OutfitPiece }) {
  if (piece.type === 'owned') {
    const { wardrobeItem } = piece;
    return (
      <View
        style={styles.piece}
        accessible
        accessibilityLabel={`${piece.substitute ? `사진 속 ${piece.item.kind !== undefined ? kindLabel(piece.item.kind) : '옷'} 대체, ` : ''}내 옷 ${wardrobeItem.color} ${wardrobeItem.visual_fit ?? ''} ${kindLabel(wardrobeItem.kind)}`}>
        <View style={styles.pieceThumb}>
          <ItemIcon item={wardrobeItem} size={44} />
          {piece.substitute && (
            <View style={styles.pieceBadge}>
              <Text style={styles.pieceBadgeText}>대체</Text>
            </View>
          )}
        </View>
        <Text style={styles.pieceName} numberOfLines={1}>{kindLabel(wardrobeItem.kind)}</Text>
        <Text style={styles.pieceMeta} numberOfLines={1}>
          {piece.similar ? `${wardrobeItem.color}(비슷)` : wardrobeItem.color}
        </Text>
        {wardrobeItem.visual_fit !== null && (
          <Text style={styles.pieceMeta} numberOfLines={1}>{wardrobeItem.visual_fit}</Text>
        )}
      </View>
    );
  }
  const kind = piece.item.kind;
  return (
    <View style={styles.piece} accessible accessibilityLabel={`필요한 옷 ${kind !== undefined ? kindLabel(kind) : ''}`}>
      <View style={[styles.pieceThumb, styles.pieceThumbMissing]}>
        {kind !== undefined && (
          <View style={styles.pieceFaded}>
            <KindIcon kind={kind} color={piece.item.color ?? null} fit={piece.item.visual_fit ?? null} size={44} />
          </View>
        )}
      </View>
      <Text style={styles.pieceName} numberOfLines={1}>{kind !== undefined ? kindLabel(kind) : '아이템'}</Text>
      <Text style={[styles.pieceMeta, styles.pieceNeed]} numberOfLines={1}>필요</Text>
    </View>
  );
}

// 태그: 높이 26, 모서리 7. 서버 값 '구매'는 화면에 '필요'로 보여 준다(DESIGN.md 8절).
// '구매'라도 가까운 종류의 내 옷이 있으면 '대체'로 보여 준다(판정 값은 구매 그대로, SPEC AC11).
function GapTag({ status, substitute = false }: { status: GapStatus; substitute?: boolean }) {
  if (status === '활용') {
    return (
      <View style={[styles.tag, styles.tagUse]}>
        <Text style={[styles.tagText, styles.tagTextUse]}>활용</Text>
      </View>
    );
  }
  if (status === '비슷함') {
    return (
      <View style={[styles.tag, styles.tagSimilar]}>
        <Text style={styles.tagText}>비슷함</Text>
      </View>
    );
  }
  if (substitute) {
    return (
      <View style={[styles.tag, styles.tagSubstitute]}>
        <Text style={styles.tagText}>대체</Text>
      </View>
    );
  }
  return (
    <View style={[styles.tag, styles.tagNeed]}>
      <Text style={styles.tagText}>필요</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // 옷 그림 칸(thumb: 왼쪽 10, 위 10, 40×48) 바로 밑, 같은 너비·모서리로.
  ownIt: { position: 'absolute', left: 10, top: 64, width: 40, height: 26, borderRadius: 8, backgroundColor: colors.purpleTint, alignItems: 'center', justifyContent: 'center' },
  ownItText: { fontFamily: fonts.bold, fontSize: 10, color: colors.textPurple },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  invalid: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  invalidText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  photo: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: '#E2D8F2',
    overflow: 'hidden',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: 80,
  },
  centerText: {
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  emptyBar: {
    marginBottom: 12,
  },
  emptyBarText: {
    flexShrink: 1,
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text,
  },
  photoButton: {
    position: 'absolute',
  },
  savedButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 6px 20px rgba(30,20,50,0.08)',
  },
  removeError: {
    position: 'absolute',
    right: layout.screenPaddingX,
    maxWidth: 220,
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.9)',
    fontFamily: fonts.regular,
    fontSize: 11,
    color: '#A23B3B',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 10,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 999,
    backgroundColor: '#E4E1EC',
    alignSelf: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: 12,
  },
  savedBar: {
    marginTop: 12,
  },
  savedBarText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  title: {
    marginTop: 16,
    marginBottom: 2,
    marginHorizontal: 4,
    fontFamily: fonts.extraBold,
    fontSize: 20,
    letterSpacing: -0.3,
    color: colors.text,
  },
  subtitle: {
    marginBottom: 12,
    marginHorizontal: 4,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  list: {
    gap: 8,
  },
  card: {
    paddingTop: 10,
    paddingBottom: 10,
    paddingLeft: 10,
    paddingRight: 12,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  thumb: {
    width: 40,
    height: 48,
    flexShrink: 0,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: {
    flex: 1,
    minWidth: 0,
  },
  cardName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  cardMeta: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  tag: {
    height: 26,
    flexShrink: 0,
    marginTop: 11,
    paddingHorizontal: 11,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagUse: {
    backgroundColor: colors.purpleTint,
  },
  tagSimilar: {
    borderWidth: 1,
    borderColor: colors.purpleLine,
    backgroundColor: colors.white,
  },
  tagSubstitute: {
    borderWidth: 1,
    borderColor: colors.purpleStrong,
    backgroundColor: colors.white,
  },
  tagNeed: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.purpleStrong,
  },
  tagText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.tagText,
  },
  tagTextUse: {
    color: colors.textPurple,
  },
  choice: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 10,
    marginLeft: 52,
    padding: 3,
    borderRadius: 13,
    backgroundColor: 'rgba(30,20,50,0.05)',
  },
  choiceGuide: {
    marginTop: 10,
    marginLeft: 55,
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textSecondary,
  },
  choiceItem: {
    flex: 1,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceItemSelected: {
    backgroundColor: colors.white,
    boxShadow: glass.selectedInnerShadow,
  },
  choiceText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textSecondary,
  },
  choiceTextSelected: {
    color: colors.onPurpleFill,
  },
  choiceError: {
    marginTop: 6,
    marginLeft: 55,
    fontFamily: fonts.regular,
    fontSize: 11,
    color: '#A23B3B',
  },
  decisionOutcome: {
    marginTop: 8,
    marginLeft: 52,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#F3EEF9',
  },
  decisionTitle: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.text,
  },
  decisionText: {
    marginTop: 3,
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  decisionLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  decisionLink: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.white,
  },
  decisionLinkText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.textPurple,
  },
  outfitSection: {
    marginTop: 20,
  },
  sectionTitle: {
    marginHorizontal: 4,
    fontFamily: fonts.extraBold,
    fontSize: 16,
    letterSpacing: -0.2,
    color: colors.text,
  },
  sectionSub: {
    marginTop: 2,
    marginBottom: 10,
    marginHorizontal: 4,
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
  },
  outfitCard: {
    padding: 12,
    gap: 10,
    marginBottom: 8,
  },
  outfitHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  outfitTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  outfitCount: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textSecondary,
  },
  pieces: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  piece: {
    width: 58,
    alignItems: 'center',
  },
  pieceThumb: {
    width: 58,
    height: 66,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.line,
  },
  pieceThumbMissing: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.purpleStrong,
  },
  pieceFaded: {
    opacity: 0.45,
  },
  pieceName: {
    marginTop: 4,
    maxWidth: 58,
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.text,
  },
  pieceMeta: {
    maxWidth: 58,
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.textSecondary,
  },
  pieceNeed: {
    fontFamily: fonts.bold,
    color: colors.textPurple,
  },
  pieceBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: colors.purpleStrong,
  },
  pieceBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 9,
    color: colors.white,
  },
  outfitNotes: {
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  outfitNote: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  needBox: {
    marginTop: 10,
    marginLeft: 55,
  },
  needRow: {
    gap: 2,
  },
  note: {
    marginTop: 10,
    marginHorizontal: 4,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  hint: {
    marginTop: 18,
  },
});
