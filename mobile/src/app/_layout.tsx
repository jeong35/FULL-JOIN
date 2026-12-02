import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { AppState, Platform } from 'react-native';
import { useEffect, useRef, useSyncExternalStore } from 'react';

import { fetchStylePreferences, updateStylePreferences } from '@/data/api';
import { enterAnalyticsScreen, flushEvents, getHomeAnalyticsScreen, recordAnalyticsBackground, resumeAnalyticsScreen, track } from '@/data/events';
import { getSession, restoreStyles, useSession } from '@/data/session';
import { loadFeed, loadWardrobe, resetUserData } from '@/data/store';
import { PurchaseCheck } from '@/components/PurchaseCheck';
import { protectNotificationAccount } from '@/data/webNotifications';
import { colors } from '@/theme';

SplashScreen.preventAutoHideAsync();

const subscribeNothing = () => () => {};

function analyticsScreen(pathname: string): string {
  if (/^\/style\/[^/]+$/.test(pathname)) return 'style_detail';
  if (/^\/result\/[^/]+$/.test(pathname)) return 'result';
  if (pathname === '/') return getHomeAnalyticsScreen();
  if (pathname === '/saved') return 'archive';
  if (pathname === '/closet') return 'wardrobe';
  if (pathname === '/chat') return 'chat';
  if (pathname === '/my') return 'my';
  if (pathname === '/recommend') return 'recommend';
  if (pathname === '/onboarding') return 'intro';
  if (pathname === '/onboarding/login') return 'login';
  if (pathname === '/onboarding/taste') return 'taste';
  if (pathname === '/onboarding/ready') return 'ready';
  if (pathname === '/add-item/kind') return 'wardrobe_add_kind';
  if (pathname === '/add-item/color-fit') return 'wardrobe_add_color_fit';
  return pathname.replace(/^\//, '').replaceAll('/', '_') || 'unknown';
}

export default function RootLayout() {
  // 11/30 은재 님 '동글동글 · 깔끔' 시안: 글꼴 Noto Sans KR → Pretendard(OFL, assets/fonts/Pretendard-LICENSE.txt).
  // 굵기는 한 단계씩 가볍게 쓴다(theme.ts fonts: bold = SemiBold, extraBold = Bold).
  const [fontsLoaded, fontError] = useFonts({
    'Pretendard-Regular': require('../../assets/fonts/Pretendard-Regular.otf'),
    'Pretendard-Medium': require('../../assets/fonts/Pretendard-Medium.otf'),
    'Pretendard-SemiBold': require('../../assets/fonts/Pretendard-SemiBold.otf'),
    'Pretendard-Bold': require('../../assets/fonts/Pretendard-Bold.otf'),
    // 12/01 은재 님 "글씨는 odit.만 돌려주시고요": 로고 'odit.'만 예전 글꼴(Noto Sans KR ExtraBold).
    // 전체 파일은 6MB라 'o d i t .' 다섯 글자만 남긴 4KB 파일(assets/fonts/OditLogo-LICENSE.txt).
    OditLogo: require('../../assets/fonts/OditLogo.ttf'),
  });
  // 웹은 글자 사이를 살짝 좁힌다(한글 UI 글꼴 기본 자간이 넓어 보이는 것). 앱(iOS · 안드로이드)은 글꼴 그대로.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const style = document.createElement('style');
    style.textContent = 'body, body * { letter-spacing: -0.015em; }';
    document.head.appendChild(style);
    return () => style.remove();
  }, []);

  // 웹은 글꼴(4종, 합쳐서 6MB쯤)을 다 받을 때까지 기다리면 그동안 빈 화면이라, 기본 글꼴로 먼저 그리고
  // 받은 뒤 바뀌게 한다(동료 피드백 11/14). 앱(iOS·안드로이드)은 글꼴이 앱 안에 있어 금방이라 기다린다.
  const ready = Platform.OS === 'web' || fontsLoaded || fontError !== null;
  const session = useSession();
  const pathname = usePathname();
  const backgroundRecorded = useRef(false);
  const userId = session?.userId ?? null;
  const previousUserId = useRef<string | null>(null);
  // 웹에서는 로그인 정보가 브라우저에만 있어서, 화면은 브라우저에서 그릴 때부터 만든다(서버에서 미리 그릴 땐 false).
  const mounted = useSyncExternalStore(subscribeNothing, () => true, () => false);

  // 경로가 바뀌면 공통 tracker에 논리 화면 이름만 전달한다.
  useEffect(() => {
    if (!mounted) return;
    enterAnalyticsScreen(analyticsScreen(pathname));
  }, [mounted, pathname]);

  // 화면을 닫거나 다른 앱으로 가는 경우에는 일반 screen_leave가 없으므로 별도 기록한다.
  useEffect(() => {
    if (!mounted) return;
    const recordBackground = () => {
      if (backgroundRecorded.current) return;
      if (!recordAnalyticsBackground()) return;
      backgroundRecorded.current = true;
      flushEvents();
    };
    if (Platform.OS === 'web' && typeof document !== 'undefined' && typeof window !== 'undefined') {
      const onVisibility = () => {
        if (document.visibilityState === 'hidden') recordBackground();
        else {
          backgroundRecorded.current = false;
          resumeAnalyticsScreen();
        }
      };
      window.addEventListener('pagehide', recordBackground);
      document.addEventListener('visibilitychange', onVisibility);
      return () => {
        window.removeEventListener('pagehide', recordBackground);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        backgroundRecorded.current = false;
        resumeAnalyticsScreen();
      } else {
        recordBackground();
      }
    });
    return () => sub.remove();
  }, [mounted]);

  // 앱을 연 횟수(재방문)와 처음 들어온 주소를 남긴다. 로그인 여부도 같이 본다.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    track('app_open', { path: window.location?.pathname ?? null, logged_in: getSession() !== null });
  }, []);

  // 로그인한 사용자가 정해지면(바뀌면) 그 사람의 옷장과 피드를 서버에서 받아 둔다.
  useEffect(() => {
    void protectNotificationAccount(userId);
    if (userId === null) return;
    if (previousUserId.current !== null && previousUserId.current !== userId) resetUserData();
    previousUserId.current = userId;
    loadWardrobe();
    loadFeed();
    void fetchStylePreferences(userId)
      .then(async (styles) => {
        const current = getSession();
        // 이 기능을 배포하기 전에 브라우저에만 있던 선택은 서버가 비어 있을 때 최초 1회 옮긴다.
        if (styles.length === 0 && current?.userId === userId && current.styles.length > 0) {
          restoreStyles(userId, await updateStylePreferences(current.styles));
          return;
        }
        restoreStyles(userId, styles);
      })
      .catch(() => {
        // 네트워크 오류면 브라우저에 남은 추구미를 유지한다.
      });
  }, [userId]);

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync();
    }
  }, [ready]);

  if (!ready || !mounted) {
    return null;
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}>
        <Stack.Screen name="chat" options={{ headerShown: false }} />
      </Stack>
      <PurchaseCheck />
    </>
  );
}
