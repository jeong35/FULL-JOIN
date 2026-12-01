// 지역 고르기 시트(11/24 코디 탭 '날씨를 볼 지역'에서 꺼냄, 11/30 은재 님 "코디 알람에서 알람 받을 위치를 설정할 수 있게").
// 현재 위치, 또는 시·도를 먼저 고르고 그 안에서 시·군·구를 고른다. 코디 탭(날씨 지역)과 마이 › 코디 알림(알림 받을 지역)이 같이 쓴다.
// 고른 지역을 어디에 쓸지는 부르는 쪽이 정한다(onPick). '현재 위치' 줄을 누르면 onLocate.
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { SIDO_LIST, type Sido } from '@/data/regions';
import { canLocate, choicesOf, METRO_SIDO, regionFor, sidoOfRegion, type Region, type RegionChoice } from '@/data/weather';
import { colors, fonts, glass } from '@/theme';

export function RegionSheet({ visible, title, locateLabel, current, onPick, onLocate, onClose }: {
  visible: boolean;
  title: string;
  locateLabel: string;
  current: Region;
  onPick: (region: Region) => void;
  onLocate: () => void;
  onClose: () => void;
}) {
  const [path, setPath] = useState<{ sido: Sido; group: RegionChoice | null } | null>(null);
  const close = () => {
    setPath(null);
    onClose();
  };
  const pick = (region: Region) => {
    setPath(null);
    onPick(region);
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="닫기">
        <Pressable style={styles.sheet} onPress={() => {}} accessible={false}>
          {path === null ? (
            <>
              <Text style={styles.title}>{title}</Text>
              <Pressable
                onPress={() => {
                  setPath(null);
                  onLocate();
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: current.current === true }}
                style={[styles.row, styles.rowLocate]}>
                <PinIcon />
                <View style={styles.flex}>
                  <Text style={[styles.rowText, current.current === true && styles.rowTextCurrent]}>{locateLabel}</Text>
                  {!canLocate() && <Text style={styles.sub}>이 기기에서는 아직 위치를 받을 수 없어요</Text>}
                </View>
              </Pressable>
              <Text style={styles.label}>도·시를 골라 주세요</Text>
              <View style={styles.sidoGrid}>
                {SIDO_LIST.map((sido) => {
                  const on = sidoOfRegion(current) === sido.name;
                  return (
                    <Pressable
                      key={sido.name}
                      onPress={() => (sido.list.length === 1 ? pick(regionFor(sido, sido.list[0])) : setPath({ sido, group: null }))}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={[styles.sidoChip, on && styles.chipOn]}>
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{sido.name}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : (
            <>
              <View style={styles.head}>
                <Pressable
                  onPress={() => setPath(path.group === null ? null : { sido: path.sido, group: null })}
                  accessibilityRole="button"
                  accessibilityLabel="한 단계 돌아가기"
                  hitSlop={10}
                  style={styles.back}>
                  <ChevronLeft />
                </Pressable>
                <Text style={styles.headTitle}>
                  {path.sido.name}
                  {path.group !== null && <Text style={styles.headPath}>{`  ›  ${path.group.name}`}</Text>}
                </Text>
              </View>
              <Text style={styles.label}>
                {path.group !== null ? '구를 골라 주세요' : METRO_SIDO.has(path.sido.name) ? '구·군을 골라 주세요' : '시·군을 골라 주세요'}
              </Text>
              <ScrollView style={styles.list} contentContainerStyle={styles.choiceGrid}>
                {(path.group?.children ?? choicesOf(path.sido)).map((choice) => {
                  const on = choice.region !== undefined
                    ? choice.region.name === current.name
                    : (choice.children ?? []).some((child) => child.region?.name === current.name);
                  return (
                    <Pressable
                      key={choice.name}
                      onPress={() => {
                        if (choice.region !== undefined) pick(choice.region);
                        else setPath({ sido: path.sido, group: choice });
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={[styles.choiceChip, on && styles.chipOn]}>
                      <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{choice.name}</Text>
                      {choice.children !== undefined && <Text style={styles.choiceMore}>›</Text>}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function PinIcon() {
  return <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textPurple} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M12 21s-6-5.4-6-10.5a6 6 0 0 1 12 0C18 15.6 12 21 12 21z" /><Path d="M14.2 10.5a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0z" /></Svg>;
}

function ChevronLeft() {
  return <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M15 6l-6 6 6 6" /></Svg>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  backdrop: { flex: 1, backgroundColor: 'rgba(30,20,50,0.3)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '70%', paddingTop: 18, paddingBottom: 30, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: colors.background },
  title: { paddingHorizontal: 20, paddingBottom: 8, fontFamily: fonts.extraBold, fontSize: 17, color: colors.text },
  row: { height: 48, paddingHorizontal: 8, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.line },
  rowLocate: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 56 },
  rowText: { fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  rowTextCurrent: { fontFamily: fonts.bold, color: colors.textPurple },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: colors.textSecondary },
  label: { marginTop: 14, marginBottom: 8, paddingHorizontal: 20, fontFamily: fonts.bold, fontSize: 13, color: colors.textSecondary },
  sidoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 20 },
  sidoChip: { width: '22.5%', height: 42, borderRadius: 12, borderWidth: 1, borderColor: glass.border, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  chipOn: { borderColor: colors.purpleLine, borderWidth: 1.5 },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  chipTextOn: { fontFamily: fonts.bold, color: colors.textPurple },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingBottom: 8 },
  back: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  headTitle: { fontFamily: fonts.extraBold, fontSize: 17, color: colors.text },
  headPath: { fontFamily: fonts.extraBold, fontSize: 17, color: colors.textPurple },
  list: { paddingHorizontal: 12 },
  choiceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 8, paddingBottom: 8 },
  choiceChip: { width: '31.5%', height: 44, paddingHorizontal: 8, borderRadius: 12, borderWidth: 1, borderColor: glass.border, backgroundColor: colors.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  choiceMore: { fontFamily: fonts.bold, fontSize: 14, color: colors.textSecondary },
});
