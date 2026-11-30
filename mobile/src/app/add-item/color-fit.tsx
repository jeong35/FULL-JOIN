import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Rect } from 'react-native-svg';

import { ChoiceSheet } from '@/components/ChoiceSheet';
import { ClothPattern } from '@/components/ClothPattern';
import { ColorSwatch } from '@/components/ColorSwatch';
import { GlassView } from '@/components/GlassView';
import { CheckMark } from '@/components/Icons';
import { KindIcon } from '@/components/KindIcon';
import { MaterialSwatch, SWATCH_NEUTRAL } from '@/components/MaterialSwatch';
import { LookIcon } from '@/components/WardrobeIcon';
import { DetailHeader, InfoBar, PrimaryButton, ProgressSteps, SegmentedControl, SmallWhiteButton } from '@/components/ui';
import {
  COLOR_HEX,
  colorsForKind,
  DENIM_COLORS,
  isKindOfSlot,
  isSlot,
  kindLabel,
  PATTERN_SHAPES,
  type Color,
  type Kind,
  type Slot,
  type VisualFit,
} from '@/data/catalog';
import { errorMessage, needsWardrobeUpdate, WARDROBE_UPDATE_MESSAGE, type NewWardrobeItem } from '@/data/api';
import { completeChatAction, markChatActionNavigation } from '@/data/chatActionTracking';
import { track } from '@/data/events';
import { addWardrobeItem, replaceWardrobeItem, useWardrobe } from '@/data/store';
import type { WardrobeItem } from '@/data/types';
import { removeWardrobePhotos, setWardrobePhoto, useWardrobePhotos } from '@/data/wardrobePhotos';
import {
  initialSelection,
  isFitGroup,
  lookFor,
  option,
  overlayKey,
  PATTERN_SHAPE_GROUP,
  argyleFor,
  weaveFor,
  patternFill,
  pickIcon,
  shapesFor,
  patternLabel,
  overlayTint,
  PRINT_COLOR_GROUP,
  selectionFromItem,
  specFor,
  useWardrobeArt,
  visible,
  wardrobeFields,
  type AddItemGroup,
  type AddItemSpec,
  type Selection,
  type WardrobeArt,
} from '@/data/wardrobeLook';
import { colors, fonts, glass, layout } from '@/theme';

// '옷 추가 ②' 색 · 핏 · 더 자세히. 11/19: 옷 추가 시안(11/15, 옷추가_눌러보기_전체-2.html)을 옮겼다.
// - 꼭 고를 것은 색뿐이다. 핏(또는 길이 · 두께)은 고르면 좋고, '모르겠어요'도 있다.
// - 목 모양 · 짜임 · 기장 · 칼라 · 소재 · 무늬 · 계절 같은 칸은 '더 자세히'에 접어 두고, 펼쳐서 고른다(안 골라도 된다).
// - 칸마다 보기와 그림, 고르면 바뀌는 그림 규칙은 data/wardrobeArt.ts(시안에서 생성)와 data/wardrobeLook.ts를 따른다.

export default function AddItemColorFitScreen() {
  // color·fit·from: 쇼핑몰에서 산 옷(from=purchase)이나 저장한 사진 속 옷(from=photo)을 넣을 때 미리 채우는 값(11/24 팀 결정 15·16번).
  // edit: 옷 자세히의 '고치기'(11/25) — 그 옷의 지금 값으로 채워 열고, 저장하면 그 옷을 고친다.
  const params = useLocalSearchParams<{ slot?: string; kind?: string; color?: string; fit?: string; from?: string; edit?: string; action_id?: string; chat_action_type?: string }>();
  useEffect(() => {
    markChatActionNavigation(params.action_id, params.chat_action_type, 'wardrobe_add_color_fit');
  }, [params.action_id, params.chat_action_type]);
  const wardrobeList = useWardrobe();
  const editing = typeof params.edit === 'string' ? wardrobeList.find((item) => item.id === params.edit) : undefined;
  const slot = isSlot(params.slot) ? params.slot : null;
  const kind = slot !== null && isKindOfSlot(slot, params.kind) ? params.kind : null;
  const from = params.from === 'purchase' || params.from === 'photo' || params.from === 'chat' ? params.from : null;
  const preset = { color: typeof params.color === 'string' ? params.color : undefined, fit: typeof params.fit === 'string' ? params.fit : undefined };
  const art = useWardrobeArt();

  if (slot === null || kind === null) {
    // 잘못된 주소로 들어온 경우. 정상 흐름에서는 생기지 않는다.
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <DetailHeader title="옷 추가" onBack={() => router.back()} />
        <Text style={styles.invalid}>부위와 종류를 먼저 골라 주세요.</Text>
      </SafeAreaView>
    );
  }

  const spec = art ? specFor(art, slot, kind) : undefined;
  if (art === null || spec === undefined) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <DetailHeader title="옷 추가" onBack={() => router.back()} />
        {art === null ? (
          <ActivityIndicator style={styles.loading} color={colors.purpleStrong} />
        ) : (
          <Text style={styles.invalid}>이 종류는 아직 넣을 수 없어요.</Text>
        )}
      </SafeAreaView>
    );
  }

  return <AddItemForm key={`${slot}-${kind}`} art={art} spec={spec} slot={slot} kind={kind} preset={editing ? { color: editing.color, fit: editing.visual_fit ?? undefined } : preset} from={from} editing={editing} actionId={params.action_id} chatActionType={params.chat_action_type} />;
}

const COLOR_COLUMNS = 6;
const COLOR_COLUMN_GAP = 10;
const TILE_GAP = 8;
const NEUTRAL_HEX = '#D9D3E3';
const UNKNOWN_FIT = '모르겠어요';
// 꾸밈 · 소재는 칸에 고른 것만 보이고, 누르면 아래에서 올라오는 시트에서 천 견본 · 설명을 보며 고른다(11/29 "안에 들어가서 고르는 게 나을 것 같은데").
const inSheet = (g: AddItemGroup) => g.ui === 'chips' && (g.role === 'mat' || g.title === '꾸밈');
const DECO_NOTES: Record<string, string> = {
  레이스: '구멍 뚫린 꽃 · 무늬 천을 덧댄 것 — 블라우스 · 원피스 장식',
  시스루: '속이 비치는 얇은 천',
};

function toggle(group: AddItemGroup, current: readonly string[], value: string): string[] {
  if (group.multi) return current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  // 한 개만 고르는 칸: 고른 걸 다시 누르면 빠진다(안 고르면 처음 값 = 라운드 등).
  return current.includes(value) ? [] : [value];
}

function AddItemForm({ art, spec, slot, kind, preset, from, editing, actionId, chatActionType }: {
  art: WardrobeArt;
  spec: AddItemSpec;
  slot: Slot;
  kind: Kind;
  preset: { color?: string; fit?: string };
  from: 'purchase' | 'photo' | 'chat' | null;
  editing?: WardrobeItem;
  actionId?: string;
  chatActionType?: string;
}) {
  // 고치기에서 종류를 그대로 두면 모양·소재·계절까지 그 옷 값 그대로 연다(종류를 바꾸면 색·핏만 가져간다).
  const sameKind = editing !== undefined && editing.slot === slot && editing.kind === kind;
  const photos = useWardrobePhotos();
  // 미리 채울 값은 그 칸에 실제로 있는 보기일 때만 고른 것으로 둔다.
  const [sel, setSel] = useState<Record<string, string[]>>(() => {
    if (sameKind) return Object.fromEntries(Object.entries(selectionFromItem(spec, editing)).map(([title, values]) => [title, [...values]]));
    const initial = initialSelection(spec);
    for (const group of spec.groups) {
      const value = group.role === 'color' ? preset.color : isFitGroup(group) ? preset.fit : undefined;
      if (value !== undefined && group.options.some((o) => option(o).v === value)) initial[group.title] = [value];
    }
    return initial;
  });
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set(
    sameKind
      // 고치기: 그 옷에 실제로 들어 있던 칸만 '고른 것'으로 본다(안 고른 짜임 등은 그대로 안 고른 채로 — 그림이 안 바뀌게).
      ? spec.groups.filter((group) => group.role === 'color' || isFitGroup(group)
        || (editing.details !== undefined && group.title in editing.details)
        || (group.role === 'mat' && (editing.material?.length ?? 0) > 0)
        || (group.title === '무늬' && (editing.pattern ?? null) !== null)
        || (group.title === '계절' && (editing.seasons?.length ?? 0) > 0)).map((group) => group.title)
      : spec.groups.filter((group) => (group.role === 'color' && preset.color) || (isFitGroup(group) && preset.fit)).map((group) => group.title),
  ));
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const wardrobe = useWardrobe();
  const insets = useSafeAreaInsets();

  const colorGroup = spec.groups.find((g) => g.role === 'color');
  const color = (sel[colorGroup?.title ?? '색']?.[0] as Color | undefined) ?? null;
  const denimFirst = (sel['소재'] ?? []).includes('데님');
  const fitGroup = spec.groups.find(isFitGroup);
  const fitValue = fitGroup ? (sel[fitGroup.title]?.[0] ?? null) : null;
  const fit = fitValue === null || fitValue === UNKNOWN_FIT ? null : (fitValue as VisualFit);
  const mainGroups = spec.groups.filter((g) => !g.more && g.role !== 'color');
  const moreGroups = spec.groups.filter((g) => g.more);
  // 짜임 칸(니트·카디건)을 안 건드렸으면 '안 고름'으로 본다 — 옷장에서처럼 지금 앱 그림(꽈배기)으로 보인다.
  const weaveGroup = spec.groups.find((g) => g.weave);
  const lookSel = weaveGroup && !touched.has(weaveGroup.title) ? { ...sel, [weaveGroup.title]: [] } : sel;
  const look = lookFor(art, spec, lookSel, kind, fit);
  const ovKey = overlayKey(spec, sel);
  const pattern = patternFill(sel, spec);

  const draft: NewWardrobeItem = { slot, kind, color: color ?? '기타', visual_fit: fit, ...wardrobeFields(spec, sel, touched) };
  const blocked = color !== null && needsWardrobeUpdate(draft);
  const summary = [kindLabel(kind), color ?? '색을 골라 주세요', fitValue, patternLabel(sel)].filter(Boolean).join(' · ');

  function choose(group: AddItemGroup, value: string) {
    if (group.fixed) return;
    const next = toggle(group, sel[group.title] ?? [], value);
    const updated: Record<string, string[]> = { ...sel, [group.title]: next };
    if (group.title === '무늬') {
      const p = next[0];
      const shapes = shapesFor(spec, p);
      updated[PATTERN_SHAPE_GROUP] = shapes ? [shapes[0]] : [];
    }
    setSel(updated);
    setTouched(new Set([...touched, group.title]));
    setSaveError(null);
    if (group.role === 'color' && next[0]) track('wardrobe_color_select', { kind, color: next[0] });
    if (isFitGroup(group) && next[0]) track('wardrobe_fit_select', { kind, fit: next[0] });
  }

  /** 시트의 '다 지우기': 고른 것을 비운다(안 보이는 기본값 — 니트의 소재 '니트' — 은 그대로). */
  function clearGroup(group: AddItemGroup) {
    const hidden = group.options.map(option).filter((o) => o.hide).map((o) => o.v);
    setSel({ ...sel, [group.title]: (sel[group.title] ?? []).filter((v) => hidden.includes(v)) });
    setTouched(new Set([...touched, group.title]));
    setSaveError(null);
  }

  // 천 견본 색: 고른 옷 색. 안 골랐거나 멀티 · 기타면 베이지(데님 · 가죽 · 스웨이드는 그 천다운 색).
  const swatchNeutral = color === null || color === '멀티' || color === '기타';
  const swatchBase = swatchNeutral ? SWATCH_NEUTRAL : COLOR_HEX[color];
  const swatchOf = (v: string, size: number) => <MaterialSwatch name={v} base={swatchBase} neutral={swatchNeutral} size={size} />;
  const sheetGroup = sheet === null ? undefined : spec.groups.find((g) => g.title === sheet);
  // 신발·가방은 부위용 설명이 따로 있다('신발|면' — 11/27). 없으면 공통 설명.
  const choiceNote = (g: AddItemGroup, v: string) => (g.role === 'mat' ? art.materialNotes[`${slot}|${v}`] ?? art.materialNotes[v] : DECO_NOTES[v]);

  function chooseShape(shape: string) {
    setSel({ ...sel, [PATTERN_SHAPE_GROUP]: [shape] });
  }

  async function save() {
    if (saving || color === null || blocked) return;
    setSaving(true);
    setSaveError(null);
    if (editing !== undefined) {
      try {
        const saved = await replaceWardrobeItem(editing.id, { ...draft, color });
        // 넣어 둔 내 옷 사진은 고친 옷으로 옮긴다.
        const photo = photos[editing.id];
        if (photo !== undefined) {
          const { added_at: _addedAt, ...rest } = photo;
          setWardrobePhoto(saved.id, rest);
          removeWardrobePhotos([editing.id]);
        }
        router.back();
      } catch (error) {
        setSaveError(errorMessage(error));
        setSaving(false);
      }
      return;
    }
    track('wardrobe_add_submit', { slot, kind, color, fit: fit ?? null });
    try {
      await addWardrobeItem({ ...draft, color });
      // 옷장 크기는 활성화(옷 5벌 이상) 목표를 재려고 같이 남긴다.
      const nextSize = wardrobe.length + 1;
      track('wardrobe_add_done', { slot, kind, wardrobe_size: nextSize });
      completeChatAction(actionId, chatActionType, 'wardrobe_add', { wardrobe_size: nextSize });
      if ([1, 3, 5, 10].includes(nextSize)) {
        const slotsCovered = new Set([...wardrobe.map((item) => item.slot), slot]).size;
        track('wardrobe_milestone', { count: nextSize, slots_covered: slotsCovered });
      }
      // 옷 추가 화면 두 장을 닫고 옷장 탭으로 돌아간다. 저장한 사진 속 옷을 넣었으면 그 사진 화면으로 돌아간다.
      if (from === 'photo') router.back();
      else router.dismissTo('/closet');
    } catch (error) {
      const message = errorMessage(error);
      track('wardrobe_add_failed', { slot, kind, error_code: message });
      track('error_shown', { screen: 'wardrobe_add_color_fit', error_code: message });
      setSaveError(message);
      setSaving(false);
    }
  }

  const groupProps = { art, spec, sel, kind, color, fit, ovKey, pattern, onChoose: choose };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <DetailHeader title={editing ? '옷 고치기' : '옷 추가'} onBack={() => router.back()} />
      {editing === undefined && <ProgressSteps current={[2, 3]} />}

      {from !== null && (
        <InfoBar style={styles.picked}>
          <Text style={styles.pickedLabel}>{from === 'purchase' ? '산 옷' : '사진 속 옷'}</Text>
          <Text style={styles.pickedValue} numberOfLines={1}>종류{preset.color ? '·색' : ''}{preset.fit ? '·핏' : ''}을 미리 채웠어요. 다르면 고쳐 주세요</Text>
        </InfoBar>
      )}
      <InfoBar
        style={styles.picked}
        right={
          <SmallWhiteButton
            label="바꾸기"
            onPress={() => (editing !== undefined
              ? router.replace({ pathname: '/add-item/kind', params: { slot, edit: editing.id } })
              : from === null ? router.back() : router.replace({ pathname: '/add-item/kind', params: { slot } }))}
          />
        }>
        <LookIcon look={look} kind={kind} color={color ?? undefined} fit={fit} size={34} />
        <Text style={styles.pickedLabel}>고른 것</Text>
        <Text style={styles.pickedValue} numberOfLines={1}>
          {slot} · {kindLabel(kind)}
        </Text>
      </InfoBar>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {colorGroup && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              색
              {denimFirst ? (
                <Text style={styles.note}> · 데님을 골라서 청 색(연청·중청·진청·흑청)이 앞에 나와요</Text>
              ) : colorGroup.note ? (
                <Text style={styles.note}> · {colorGroup.note}</Text>
              ) : null}
            </Text>
            <ColorGrid
              colors={withDenim(colorGroup.options.map((o) => option(o).v as Color), denimFirst || isDenimColor(color))}
              fallback={colorsForKind(kind)}
              value={color}
              onChange={(c) => choose(colorGroup, c)}
            />
          </View>
        )}

        {mainGroups.map((g) => (
          <View key={g.title} style={styles.section}>
            <Text style={styles.sectionTitle}>
              {g.label ?? g.title}
              {g.note ? <Text style={styles.note}> · {g.note}</Text> : null}
            </Text>
            <GroupOptions group={g} {...groupProps} />
          </View>
        ))}

        {moreGroups.length > 0 && (
          <GlassView radius={14} style={styles.more}>
            <Pressable
              onPress={() => setOpen(!open)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              style={styles.moreHead}>
              <View style={styles.moreHeadText}>
                <Text style={styles.moreTitle}>
                  더 자세히<Text style={styles.note}> · 안 골라도 돼요</Text>
                </Text>
                {/* 칸 이름을 다 늘어놓으면(니트는 12칸) 길어서 짧은 안내로(11/27) */}
                <Text style={styles.moreNames}>옷의 디테일을 정해요</Text>
              </View>
              <Text style={styles.moreToggle}>{open ? '접기 ▴' : '펼치기 ▾'}</Text>
            </Pressable>
            {open &&
              moreGroups
                .filter((g) => visible(g, sel))
                .map((g) => (
                  <View key={g.title} style={styles.moreGroup}>
                    <Text style={styles.moreGroupTitle}>
                      {g.label ?? g.title}
                      {g.note ? <Text style={styles.note}> · {g.note}</Text> : null}
                    </Text>
                    {inSheet(g) ? (
                      <ChoiceField group={g} chosen={sel[g.title] ?? []} swatch={(v) => swatchOf(v, 22)} onPress={() => setSheet(g.title)} />
                    ) : (
                      <GroupOptions group={g} {...groupProps} />
                    )}
                    {g.title === '무늬' && sel['무늬']?.[0] !== undefined && sel['무늬'][0] in PATTERN_SHAPES && (
                      <PatternShapes
                        pattern={sel['무늬'][0] as keyof typeof PATTERN_SHAPES}
                        value={sel[PATTERN_SHAPE_GROUP]?.[0] ?? null}
                        base={color && color !== '멀티' && color !== '기타' ? COLOR_HEX[color] : NEUTRAL_HEX}
                        onChange={chooseShape}
                      />
                    )}
                  </View>
                ))}
          </GlassView>
        )}
      </ScrollView>

      {sheetGroup !== undefined && (
        <ChoiceSheet
          visible
          title={sheetGroup.label ?? sheetGroup.title}
          note={sheetGroup.note}
          choices={sheetGroup.options.map(option).filter((o) => !o.hide).map((o) => ({ v: o.v, label: o.label ?? o.v, desc: choiceNote(sheetGroup, o.v) }))}
          selected={sel[sheetGroup.title] ?? []}
          multi={sheetGroup.multi === true}
          swatch={(v) => swatchOf(v, 40)}
          onToggle={(v) => choose(sheetGroup, v)}
          onClear={() => clearGroup(sheetGroup)}
          onClose={() => setSheet(null)}
        />
      )}

      <View style={[styles.footer, { paddingBottom: Math.max(24, insets.bottom) }]}>
        <Text style={[styles.summary, (saveError !== null || blocked) && styles.summaryError]}>
          {saveError ?? (blocked ? WARDROBE_UPDATE_MESSAGE : summary)}
        </Text>
        <PrimaryButton
          label={editing ? (saving ? '고치는 중…' : '고친 대로 저장') : saving ? '넣는 중…' : '옷장에 넣기'}
          onPress={save}
          disabled={color === null || blocked || saving}
        />
      </View>
    </SafeAreaView>
  );
}

type GroupProps = {
  group: AddItemGroup;
  art: WardrobeArt;
  spec: AddItemSpec;
  sel: Selection;
  kind: Kind;
  color: Color | null;
  /** 고른 핏. 그림 칸도 이 핏 그림으로 보여 준다(11/27 "슬림이라고 하면 목 선택에도 슬림이라고 바로바로"). */
  fit: VisualFit | null;
  ovKey: string;
  pattern: string | null;
  onChoose: (group: AddItemGroup, value: string) => void;
};

function GroupOptions({ group, art, spec, sel, kind, color, fit, ovKey, pattern, onChoose }: GroupProps) {
  const { width } = useWindowDimensions();
  const chosen = sel[group.title] ?? [];
  const options = group.options.map(option).filter((o) => !o.hide);

  if (group.ui === 'seg') {
    return (
      <SegmentedControl
        options={options.map((o) => o.v)}
        value={chosen[0] ?? null}
        onChange={(v) => onChoose(group, v)}
        fontSize={13}
      />
    );
  }

  // 색 칸(색 · 프린팅 색 같은 고르는 색): 옷 색과 같은 색 칩.
  if (group.ui === 'swg') {
    return (
      <ColorGrid
        colors={options.map((o) => o.v as Color)}
        fallback={[]}
        value={(chosen[0] as Color | undefined) ?? null}
        onChange={(c) => onChoose(group, c)}
        inset={group.more ? 26 : 0}
      />
    );
  }

  const tintGroup = spec.groups.find((g) => g.tint);
  const tintSel = tintGroup ? ((sel[tintGroup.title]?.[0] as Color | undefined) ?? null) : null;
  // 핏별 그림이 있으면 그 핏으로(옷장 · 위 '고른 것' 그림과 같게). 없으면 레귤러 그림.
  const fitName = fit === '슬림' || fit === '오버사이즈' ? fit : null;
  const fitIcon = (id: string) => (fitName !== null ? art.icons[`${id}@${fitName}`] : undefined) ?? art.icons[id];

  if (group.ui === 'grid') {
    const columns = options.length === 5 ? 5 : 4;
    // '더 자세히' 카드 안은 카드 테두리(양쪽 1)와 안쪽 여백(양쪽 12)만큼 좁다.
    const inner = width - layout.screenPaddingX * 2 - (group.more ? 26 : 0);
    const tileWidth = Math.floor((inner - TILE_GAP * (columns - 1)) / columns);
    return (
      <View style={styles.tileGrid}>
        {options.map((o) => {
          // 보기 그림 = 이 보기를 골랐을 때 옷 그림(지금 고른 기장 · 디테일 등과 조합, 11/27 크롭이면 목 모양 칸도 크롭으로).
          // 아가일 모양 칸은 보기마다 제 모양을, 다른 칸은 이 보기를 골랐을 때의 아가일 · 결(반팔이면 반팔 소매에 맞춘 것)을.
          const tileSel = o.ag ? { ...sel, [PATTERN_SHAPE_GROUP]: [o.v] } : o.icon ? { ...sel, [group.title]: [o.v] } : sel;
          const tileId = o.ag ? pickIcon(spec, sel) : o.icon ? pickIcon(spec, tileSel) : null;
          const picked = tileId !== null ? fitIcon(tileId) : undefined;
          const ovName = o.ov ?? (group.nooverlay ? '' : ovKey);
          // 니트 골지는 하프넥 · 터틀넥 목에도 골지 줄(옷 그림과 같게)
          const layers = picked && ovName.startsWith('kn|골지|') && picked.ribs?.length ? { ...picked, details: [...picked.details, ...picked.ribs] } : picked;
          const argyle = argyleFor(art, spec, tileSel, fit);
          // 그림 칸은 지금 고른 색 · 무늬로 칠한다. 짜임 칸은 보기마다 제 결을, 나머지 칸은 지금 고른 결을 덮는다.
          const ov = weaveFor(art, ovName, tileSel, fit);
          // 프린팅 칸은 보기마다 제 프린팅을 지금 고른 프린팅 색으로
          const pr = o.pr ? weaveFor(art, o.pr, tileSel, fit) : null;
          const prColor = (sel[PRINT_COLOR_GROUP]?.[0] as Color | undefined) ?? null;
          // 짜임 칸의 노르딕 보기는 고른 노르딕 색으로, 다른 칸 그림은 지금 고른 노르딕이면 그 색으로
          const ovTint = !tintGroup ? null : o.ov ? (tintGroup.cond?.in?.includes(o.v) ? tintSel : null) : ov ? overlayTint(spec, sel) : null;
          return (
            <Tile
              key={o.v}
              label={o.label ?? o.v}
              width={tileWidth}
              selected={chosen.includes(o.v)}
              disabled={group.fixed === true}
              onPress={() => onChoose(group, o.v)}>
              {layers ? (
                <KindIcon
                  kind={kind}
                  color={color ?? undefined}
                  size={Math.min(tileWidth - 10, 60)}
                  layers={layers}
                  place={spec.place}
                  overlay={ov ?? null}
                  pattern={pattern}
                  print={pr ? { lines: pr.lines, color: prColor } : null}
                  overlayColor={ovTint}
                  argyle={argyle}
                />
              ) : null}
            </Tile>
          );
        })}
      </View>
    );
  }

  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const selected = chosen.includes(o.v);
        return (
          <Pressable
            key={o.v}
            onPress={() => onChoose(group, o.v)}
            disabled={group.fixed === true}
            accessibilityRole="button"
            accessibilityLabel={o.label ?? o.v}
            accessibilityState={{ selected, disabled: group.fixed === true }}
            style={[styles.chip, selected && styles.chipSelected, group.fixed && !selected && styles.chipDisabled]}>
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{o.label ?? o.v}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// 꾸밈 · 소재 칸: 고른 것(작은 천 견본 + 이름)만 한 줄로. 누르면 시트가 열린다. 이름에 들어 있어 정해진 칸(데님팬츠의 데님 등)은 못 바꾼다.
function ChoiceField({ group, chosen, swatch, onPress }: {
  group: AddItemGroup;
  chosen: readonly string[];
  swatch: (v: string) => ReactNode;
  onPress: () => void;
}) {
  const picked = group.options.map(option).filter((o) => !o.hide && chosen.includes(o.v));
  const fixed = group.fixed === true;
  return (
    <Pressable
      onPress={onPress}
      disabled={fixed}
      accessibilityRole="button"
      accessibilityLabel={`${group.label ?? group.title} 고르기${picked.length ? `, ${picked.map((o) => o.label ?? o.v).join(', ')} 골랐어요` : ''}`}
      style={[styles.field, picked.length > 0 && styles.fieldOn]}>
      {picked.length > 0 ? (
        <View style={styles.fieldPicked}>
          {picked.slice(0, 3).map((o) => (
            <View key={o.v}>{swatch(o.v)}</View>
          ))}
          <Text style={styles.fieldValue} numberOfLines={1}>
            {picked.map((o) => o.label ?? o.v).join(' · ')}
          </Text>
        </View>
      ) : (
        <Text style={styles.fieldEmpty}>안 골랐어요</Text>
      )}
      {!fixed && <Text style={styles.fieldGo}>{picked.length ? '바꾸기 ›' : '고르기 ›'}</Text>}
    </Pressable>
  );
}

// 그림 칸: 옷 추가의 종류 그림 칸과 같은 각진 네모(11/04 화면 모양 결정).
function Tile({
  label,
  width,
  selected,
  disabled,
  onPress,
  children,
}: {
  label: string;
  width: number;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      style={[styles.tile, { width }, selected && styles.tileSelected]}>
      <View style={styles.tileImage}>{children}</View>
      <Text style={[styles.tileLabel, selected && styles.tileLabelSelected]} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

function PatternShapes({
  pattern,
  value,
  base,
  onChange,
}: {
  pattern: keyof typeof PATTERN_SHAPES;
  value: string | null;
  base: string;
  onChange: (shape: string) => void;
}) {
  return (
    <View style={styles.shapes}>
      <Text style={styles.shapesTitle}>{pattern} 모양</Text>
      <View style={styles.shapeRow}>
        {PATTERN_SHAPES[pattern].map((shape, i) => {
          const selected = shape === value;
          return (
            <Pressable
              key={shape}
              onPress={() => onChange(shape)}
              accessibilityRole="button"
              accessibilityLabel={shape}
              accessibilityState={{ selected }}
              style={styles.shape}>
              <View style={[styles.shapeSwatch, selected && styles.shapeSwatchSelected]}>
                <Svg width={40} height={40} viewBox="0 0 16 16">
                  <Defs>
                    <ClothPattern id={`shape-${pattern}-${i}`} kind={shape} base={base} />
                  </Defs>
                  <Rect width={16} height={16} fill={`url(#shape-${pattern}-${i})`} />
                </Svg>
              </View>
              <Text style={[styles.shapeLabel, selected && styles.tileLabelSelected]}>{shape}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function ColorGrid({
  colors: list,
  fallback,
  value,
  onChange,
  inset = 0,
}: {
  colors: readonly Color[];
  fallback: readonly Color[];
  value: Color | null;
  onChange: (color: Color) => void;
  /** '더 자세히' 카드 안처럼 좁은 곳이면 줄어든 폭 */
  inset?: number;
}) {
  const { width } = useWindowDimensions();
  const chipWidth = (width - layout.screenPaddingX * 2 - inset - COLOR_COLUMN_GAP * (COLOR_COLUMNS - 1)) / COLOR_COLUMNS;
  return (
    <View style={styles.colorGrid}>
      {(list.length ? list : fallback).map((c) => (
        <ColorChip key={c} color={c} width={chipWidth} selected={c === value} onPress={() => onChange(c)} />
      ))}
    </View>
  );
}

function ColorChip({
  color,
  width,
  selected,
  onPress,
}: {
  color: Color;
  width: number;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={color}
      accessibilityState={{ selected }}
      style={[styles.colorChip, { width }]}>
      <View style={[styles.chipSwatchWrap, selected && styles.chipSelectedRing]}>
        <ColorSwatch color={color} width={width} height={44} questionSize={15} />
        {selected && (
          <View style={styles.chipCheck}>
            <CheckMark size={20} fill={colors.white} />
          </View>
        )}
      </View>
      <Text style={[styles.colorLabel, selected && styles.colorLabelSelected]} numberOfLines={1}>
        {color}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  invalid: {
    marginTop: 40,
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  loading: {
    marginTop: 60,
  },
  picked: {
    marginTop: 16,
    marginHorizontal: layout.screenPaddingX,
  },
  pickedLabel: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
  },
  pickedValue: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 16,
  },
  section: {
    paddingTop: 20,
    paddingHorizontal: layout.screenPaddingX,
  },
  sectionTitle: {
    marginHorizontal: 4,
    marginBottom: 10,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  note: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textSecondary,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: COLOR_COLUMN_GAP,
    rowGap: 12,
  },
  colorChip: {
    alignItems: 'center',
    gap: 5,
  },
  chipSwatchWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelectedRing: {
    boxShadow: `0 0 0 2px ${colors.background}, 0 0 0 4px ${colors.purpleStrong}`,
  },
  chipCheck: {
    position: 'absolute',
  },
  colorLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    letterSpacing: -0.4,
    color: colors.text,
  },
  colorLabelSelected: {
    fontFamily: fonts.bold,
    color: colors.textPurple,
  },
  more: {
    marginTop: 20,
    marginHorizontal: layout.screenPaddingX,
    paddingBottom: 4,
  },
  moreHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
  },
  moreHeadText: {
    flex: 1,
  },
  moreTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.text,
  },
  moreNames: {
    marginTop: 3,
    fontFamily: fonts.regular,
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  moreToggle: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textPurple,
  },
  moreGroup: {
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  moreGroupTitle: {
    marginTop: 4,
    marginBottom: 8,
    marginHorizontal: 2,
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: colors.text,
  },
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TILE_GAP,
  },
  tile: {
    padding: 4,
    borderWidth: 1,
    borderColor: glass.border,
    backgroundColor: colors.white,
  },
  tileSelected: {
    padding: 3,
    borderWidth: 2,
    borderColor: colors.purpleStrong,
    boxShadow: glass.selectedCardShadow,
  },
  tileImage: {
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.photoPlaceholder,
  },
  tileLabel: {
    marginTop: 5,
    marginBottom: 2,
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: 11,
    letterSpacing: -0.3,
    color: colors.text,
  },
  tileLabelSelected: {
    fontFamily: fonts.bold,
    color: colors.textPurple,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: glass.border,
  },
  chipSelected: {
    backgroundColor: colors.white,
    borderColor: colors.purpleLine,
    borderWidth: 1.5,
  },
  chipDisabled: {
    opacity: 0.45,
  },
  chipText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
  },
  chipTextSelected: {
    fontFamily: fonts.bold,
    color: colors.textPurple,
  },
  field: {
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: glass.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  fieldOn: {
    borderColor: colors.purpleLine,
    borderWidth: 1.5,
  },
  fieldPicked: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fieldValue: {
    flexShrink: 1,
    marginLeft: 2,
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.textPurple,
  },
  fieldEmpty: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  fieldGo: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textPurple,
  },
  shapes: {
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.white,
  },
  shapesTitle: {
    marginBottom: 8,
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textSecondary,
  },
  shapeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  shape: {
    alignItems: 'center',
    gap: 4,
    width: 52,
  },
  shapeSwatch: {
    padding: 2,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  shapeSwatchSelected: {
    borderColor: colors.purpleStrong,
  },
  shapeLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textSecondary,
  },
  footer: {
    paddingTop: 12,
    paddingHorizontal: layout.screenPaddingX,
  },
  summary: {
    marginBottom: 10,
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  summaryError: {
    color: colors.textPurple,
    fontFamily: fonts.bold,
  },
});

// 소재에서 데님을 고르면(데님 스커트·데님 셔츠 등) 색 칸 앞에 청 색을 놓는다(11/27 은재 님).
// 데님 종류(데님팬츠·데님재킷)는 원래 앞에 있다. 청 색을 고른 채 데님을 빼도 고른 색이 보이게 남긴다.
function isDenimColor(c: Color | null): boolean {
  return c !== null && (DENIM_COLORS as readonly Color[]).includes(c);
}

function withDenim(list: readonly Color[], denim: boolean): readonly Color[] {
  if (!denim || list.some((c) => isDenimColor(c))) return list;
  return [...DENIM_COLORS, ...list];
}
