import { useFocusEffect } from '@react-navigation/native';
import { router, useGlobalSearchParams, useSegments } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';
import {
  HOME_HREF,
  forgetCurrentPage,
  getCurrentHref,
  schedulePage,
  takePreviousPage,
  wasOpenedDirectly,
} from './navigation-history';

// Back handlers of the pages in focus, newest last.
let pageHandlers = [];

/** Goes to the page the user came from. */
export function goBack(fallback) {
  const { href, params } = takePreviousPage(fallback);
  router.navigate({ pathname: href, params });
}

/** router.replace that also drops the open page from the back history. */
export function replacePage(href) {
  forgetCurrentPage();
  router.replace(href);
}

/** For an item opened straight from search / Home: leaves the page. Returns false when it has a list to show. */
export function leaveIfOpenedDirectly() {
  if (!wasOpenedDirectly()) return false;
  goBack();
  return true;
}

/**
 * Phone back button for a page with inner steps. Pass the same function as the page's own arrow while an
 * inner step is open, or null when back should leave the page.
 */
export function usePageBack(handler) {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  useFocusEffect(useCallback(() => {
    const run = () => {
      if (!handlerRef.current) return false;
      handlerRef.current();
      return true;
    };
    pageHandlers = [...pageHandlers, run];
    return () => {
      pageHandlers = pageHandlers.filter((item) => item !== run);
    };
  }, []));
}

function handleHardwareBack() {
  const href = getCurrentHref();
  if (href === '/payment-success') {
    // The login screens can be under this page.
    router.replace(HOME_HREF);
    return true;
  }
  // Login, OTP, profile setup...: a normal stack, the navigator's own back is right.
  if (!href.startsWith('/(drawer)')) return false;
  if ([...pageHandlers].reverse().some((run) => run())) return true;
  if (href === HOME_HREF) {
    BackHandler.exitApp();
    return true;
  }
  goBack();
  return true;
}

/** Rendered once at the root: records the pages and handles the phone's back button. */
export function BackNavigation() {
  const segments = useSegments();
  const params = useGlobalSearchParams();
  const pageKey = JSON.stringify([segments, params]);

  useEffect(() => {
    const [pageSegments, pageParams] = JSON.parse(pageKey);
    schedulePage(pageSegments, pageParams);
    if (Platform.OS !== 'android') return undefined;
    // Android asks the newest listener first. Added again on each page so it stays ahead of the
    // navigator's listener, but behind anything opened later (side menu, Career Bee).
    const subscription = BackHandler.addEventListener('hardwareBackPress', handleHardwareBack);
    return () => subscription.remove();
  }, [pageKey]);

  return null;
}
