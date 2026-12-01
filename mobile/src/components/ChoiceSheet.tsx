// 보기 고르기 시트(아래에서 올라옴, 11/29 은재 님 "꾸밈 소재 칸은 안에 들어가서 고르는 게 나을 것 같은데").
// 옷 추가 '더 자세히'의 소재 · 꾸밈: 칸에는 고른 것만 한 줄로 보이고, 누르면 이 시트에서 천 견본 · 이름 · 설명을 보며 고른다.
// 여러 개 고르는 칸은 눌러서 넣고 빼고, '다 골랐어요'로 닫는다. '다 지우기'는 고른 것을 비운다.
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { colors, fonts, layout, radii } from '@/theme';

export type Choice = { v: string; label: string; desc?: string };

export function ChoiceSheet({ visible, title, note, choices, selected, multi, swatch, onToggle, onClear, onClose }: {
  visible: boolean;
  title: string;
  note?: string;
  choices: readonly Choice[];
  selected: readonly string[];
  multi: boolean;
  swatch: (v: string) => ReactNode;
  onToggle: (v: string) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const count = choices.filter((c) => selected.includes(c.v)).length;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.flex} onPress={onClose} accessibilityLabel="닫기" />
        <View style={[styles.sheet, { paddingBottom: Math.max(20, insets.bottom + 8) }]}>
          <View style={styles.handle} />
          <View style={styles.head}>
            <Text style={styles.title}>{title}</Text>
            {multi && count > 0 && <Text style={styles.count}>{count}개 골랐어요</Text>}
          </View>
          {note ? <Text style={styles.note}>{note}{multi ? ' · 여러 개 골라도 돼요' : ''}</Text> : null}
          <ScrollView contentContainerStyle={styles.list}>
            {choices.map((c) => {
              const on = selected.includes(c.v);
              return (
                <Pressable
                  key={c.v}
                  onPress={() => onToggle(c.v)}
                  accessibilityRole={multi ? 'checkbox' : 'radio'}
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={c.label}
                  style={[styles.row, on && styles.rowOn]}>
                  {swatch(c.v)}
                  <View style={styles.flex}>
                    <Text style={[styles.name, on && styles.nameOn]}>{c.label}</Text>
                    {c.desc ? <Text style={styles.desc} numberOfLines={2}>{c.desc}</Text> : null}
                  </View>
                  <View style={[styles.check, on && styles.checkOn]}>{on && <CheckIcon />}</View>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.foot}>
            <Pressable onPress={onClear} disabled={count === 0} accessibilityRole="button" style={[styles.clear, count === 0 && styles.clearOff]}>
              <Text style={styles.clearText}>다 지우기</Text>
            </Pressable>
            <Pressable onPress={onClose} accessibilityRole="button" style={styles.done}>
              <Text style={styles.doneText}>다 골랐어요</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function CheckIcon() {
  return <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={colors.white} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  backdrop: { flex: 1, backgroundColor: 'rgba(30,20,50,0.3)' },
  sheet: { maxHeight: '80%', paddingTop: 8, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: colors.background },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: 12, backgroundColor: colors.purpleLine },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 4 },
  title: { fontFamily: fonts.extraBold, fontSize: 17, color: colors.text },
  count: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPurple },
  note: { paddingHorizontal: 20, paddingBottom: 10, fontFamily: fonts.regular, fontSize: 12, color: colors.textSecondary },
  list: { paddingHorizontal: layout.screenPaddingX, paddingBottom: 12, gap: 6 },
  row: { minHeight: 58, paddingVertical: 8, paddingLeft: 9, paddingRight: 12, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.white, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowOn: { borderColor: colors.purpleStrong },
  name: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  nameOn: { color: colors.textPurple },
  desc: { marginTop: 2, fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: colors.purpleStrong, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.textPurple, borderColor: colors.textPurple },
  foot: { flexDirection: 'row', gap: 8, marginHorizontal: layout.screenPaddingX, marginTop: 4 },
  clear: { flex: 1, height: 50, borderRadius: radii.button, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.purpleLine, alignItems: 'center', justifyContent: 'center' },
  clearOff: { opacity: 0.45 },
  clearText: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPurple },
  done: { flex: 2, height: 50, borderRadius: radii.button, backgroundColor: colors.purpleFill, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontFamily: fonts.bold, fontSize: 15, color: colors.onPurpleFill },
});
