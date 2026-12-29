// The pages the user visited, in order. The drawer and the bottom tabs are two separate navigators and
// neither remembers the order across both, so "back" always ended on Home. Both the phone's back button
// and the arrows on the pages use this list instead (see back-navigation.jsx).
export const HOME_HREF = '/(drawer)/(tabs)';

const MAX_ENTRIES = 50;
// These only forward to another page: going back to one would send the user forward again.
const FORWARDING_PAGES = new Set([
  '/(drawer)',
  '/(drawer)/library',
  '/(drawer)/learn',
  '/(drawer)/profile-redirect',
  '/(drawer)/psychometric-test',
]);
// Pages where another id is another page. Elsewhere new params only update the page that is open.
const PAGE_ID_PARAM = {
  '/(drawer)/entrance-exam-detail': 'examId',
  '/(drawer)/assessment-report': 'attemptId',
};
const SIGNED_OUT_PAGES = new Set(['auth-entry', 'login']);

let entries = [];
let currentHref = '';
let returningHref = '';
const seenSearchKeys = new Set();

// Opening a tab from a menu page shows the previously open tab for a moment. A page is recorded only once
// it has settled, or earlier when something needs the history.
const SETTLE_MS = 100;
let pending = null;

function flushPending() {
  if (!pending) return;
  const { segments, params, timer } = pending;
  clearTimeout(timer);
  pending = null;
  recordPage(segments, params);
}

/** Called on every page change; a newer page within SETTLE_MS takes the place of this one. */
export function schedulePage(segments, params) {
  if (pending) clearTimeout(pending.timer);
  pending = { segments, params, timer: setTimeout(flushPending, SETTLE_MS) };
}

const last = () => entries[entries.length - 1] || null;

function isSamePage(entry, href, params) {
  if (entry?.href !== href) return false;
  const idParam = PAGE_ID_PARAM[href];
  return !idParam || String(entry.params[idParam] ?? '') === String(params[idParam] ?? '');
}

/** Adds a page, from expo-router's segments and params. */
export function recordPage(segments, routeParams) {
  const href = `/${segments.join('/')}`;
  const params = { ...routeParams };
  currentHref = href;

  if (segments[0] !== '(drawer)') {
    if (SIGNED_OUT_PAGES.has(segments[0])) entries = [];
    return;
  }
  if (FORWARDING_PAGES.has(href)) return;

  // A new searchKey means one item was picked elsewhere (search, Career Bee, a Home card).
  const searchKey = typeof params.searchKey === 'string' ? params.searchKey : '';
  const isNewPick = Boolean(searchKey) && !seenSearchKeys.has(searchKey);
  if (isNewPick) seenSearchKeys.add(searchKey);

  const top = last();
  if (isSamePage(top, href, params)) {
    top.params = params;
    // Picked while already on this page: back shows this page's list first.
    if (isNewPick) top.openedDirectly = false;
    return;
  }
  returningHref = '';
  const entry = { href, params, openedDirectly: isNewPick };
  // Home is the start: nothing is behind it.
  entries = href === HOME_HREF ? [entry] : [...entries, entry].slice(-MAX_ENTRIES);
}

export function getCurrentHref() {
  flushPending();
  return currentHref;
}

/** Removes the open page and returns the one to show. `fallback` is used when nothing is behind it. */
export function takePreviousPage(fallback = HOME_HREF) {
  flushPending();
  entries = entries.slice(0, -1);
  const target = last() || { href: fallback, params: {} };
  returningHref = target.href;
  return target;
}

/** For a page that is about to be replaced: back must not return to it. */
export function forgetCurrentPage() {
  flushPending();
  entries = entries.slice(0, -1);
}

/** True while `href` is shown because the user came back to it (it should keep its state). */
export const isReturningTo = (href) => returningHref === href;

/** True when the open page was entered straight on one item, so its list was never shown. */
export function wasOpenedDirectly() {
  flushPending();
  return Boolean(last()?.openedDirectly);
}

/** The user is using this page's own list now: back from an item returns to the list. */
export function stayOnPage() {
  flushPending();
  const top = last();
  if (top) top.openedDirectly = false;
}
