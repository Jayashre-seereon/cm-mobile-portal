import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { notifications as notificationItems } from './careermap-data';
import { ensureAccessToken } from './api/axios';
import { getNotifications, markNotificationsRead } from './api/notificationApi';
import { getMentorBookings, getSubscriptions, getTestHistory } from './api/profile';
import { useAuthStore } from './store/auth-store';
import { mapApiUserToProfile, mergeServerProfile } from './utils/auth';
const planFeatures = {
    psychometric: ['psychometric-test'],
    premium: ['psychometric-test', 'book-mentor', 'master-class'],
    infocentre: ['psychometric-test', 'book-mentor', 'master-class', 'scholarship', 'career-library'],
    abroad: ['abroad-consultancy'],
};
const initialOnboardingState = {
    userType: '',
    name: '',
    childName: '',
    selectedClass: '',
    selectedStream: '',
    selectedInterests: [],
    selectedClarity: '',
    selectedStrengths: [],
    selectedPriorities: [],
    selectedGuidance: '',
};
const initialUserProfile = {
    name: '',
    email: '',
    mobile: '',
    password: '',
    address: '',
    city: '',
    stateName: '',
    district: '',
    country: 'India',
    gender: '',
    dob: '',
    childName: '',
};
const initialPreferences = {
    darkMode: false,
    notifications: {
        pushNotifications: true,
        scholarshipAlerts: true,
        mentorReminders: false,
    },
};
const initialSavedCareers = ['Software Engineering', 'UX Design', 'Psychology', 'Digital Marketing'];
const initialTestHistory = [];
const initialBookings = [];
const initialFreeAccessUsage = {
    'career-library': null,
    'master-class': null,
    'book-mentor': null,
    scholarship: null,
    'abroad-consultancy': null,
};
const AppStateContext = createContext(null);

const APP_STATE_STORAGE_KEY = 'careermap-app-state';

function persistAppState(nextState) {
    if (typeof window === 'undefined' || !window.localStorage) {
        return;
    }

    try {
        window.localStorage.setItem(APP_STATE_STORAGE_KEY, JSON.stringify({
            activePlanId: nextState.activePlanId ?? null,
            freeAccessUsage: nextState.freeAccessUsage ?? initialFreeAccessUsage,
        }));
    }
    catch {
        // Ignore storage failures in restricted browser modes.
    }
}

function clearPersistedAppState() {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage?.removeItem(APP_STATE_STORAGE_KEY);
        window.localStorage?.removeItem('userPortalData');
        window.sessionStorage?.clear();
    } catch {
        // In-memory state is still reset when storage is unavailable.
    }
}

function extractResponseItems(response) {
    const candidates = [
        response?.data?.data,
        response?.data?.results,
        response?.data,
        response?.results,
        response,
    ];

    for (const candidate of candidates) {
        if (Array.isArray(candidate)) {
            return candidate.filter(Boolean);
        }
    }

    return [];
}

function extractDashboardUser(response) {
    const data = response?.data?.data ?? response?.data ?? response;
    return data?.user ?? data?.profile ?? data?.userProfile ?? (data && (data.id || data._id || data.email) ? data : null);
}

function formatDateLabel(value) {
    if (!value) {
        return '';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return String(value);
    }

    return date.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });
}

function formatValidityDays(value) {
    if (value === null || value === undefined || value === '') {
        return '';
    }

    const numericValue = Number(value);
    if (!Number.isNaN(numericValue) && String(value).trim() !== '') {
        return `${numericValue} days`;
    }

    return formatDateLabel(value);
}

function mapTestHistoryItem(item, index = 0) {
    const title = item?.title || item?.testName || item?.quizName || item?.name || `Test ${index + 1}`;
    const statusText = item?.status || item?.result || item?.attemptStatus || '';
    const dateText = formatDateLabel(item?.completedAt || item?.completed_at || item?.createdAt || item?.created_at || item?.date);
    const scoreText = item?.score != null ? `Score: ${item.score}` : '';
    const subtitle = [statusText ? `Status: ${statusText}` : '', dateText ? `Date: ${dateText}` : '', scoreText].filter(Boolean).join(' • ');

    return {
        id: String(item?.id ?? `test-${index}`),
        title,
        subtitle: subtitle || item?.subtitle || 'Test history item',
        status: statusText || 'Completed',
    };
}

function mapBookingItem(item, index = 0) {
    const mentorName = item?.mentorName || item?.mentor?.name || item?.mentor?.fullName || item?.mentor?.mentorName || `Mentor Booking ${index + 1}`;
    const date = formatDateLabel(item?.date || item?.bookingDate || item?.appointmentDate || item?.scheduledAt || item?.slotDate);
    const time = item?.time || item?.slotTime || item?.startTime || item?.appointmentTime || item?.slot || '';

    return {
        id: String(item?.id ?? `booking-${index}`),
        mentorName,
        date: date || 'Date not available',
        time: time || 'Time not available',
        status: item?.status || item?.bookingStatus || 'Confirmed',
    };
}

function mapSubscriptionItem(item, index = 0) {
    const planName = item?.planName || item?.plan_name || item?.plan?.name || item?.plan || `Subscription ${index + 1}`;
    const expiryDate = formatDateLabel(item?.expiryDate || item?.expiry_date || item?.endDate || item?.validUntil || item?.renewalDate);
    const transactionId = item?.transactionId || item?.transaction_id || item?.transaction || item?.reference || '';
    const price = item?.price != null ? `Rs ${item.price}` : item?.amount != null ? `Rs ${item.amount}` : '';

    return {
        id: String(item?.id ?? `subscription-${index}`),
        planName,
        price: price || 'Subscription active',
        expiryDate: expiryDate || 'Expiry date not available',
        transactionId: transactionId || 'Transaction not available',
        status: item?.status || 'Active',
    };
}

function getPlanIdFromSubscription(item) {
    const planText = String(item?.planName || item?.plan_name || item?.plan?.name || item?.plan || '').toLowerCase();

    if (planText.includes('psychometric') && planText.includes('counsell')) {
        return 'premium';
    }

    if (planText.includes('psychometric')) {
        return 'psychometric';
    }

    if (planText.includes('infocentre') || planText.includes('info centre')) {
        return 'infocentre';
    }

    if (planText.includes('abroad')) {
        return 'abroad';
    }

    if (planText.includes('premium')) {
        return 'premium';
    }

    return '';
}

// Feature keys used by isUnlocked()/canAccessFreeDetail(), matched against the module titles of the
// backend plan behind each active subscription (subscriptions include plan.modules).
const moduleFeatureMatchers = [
    ['psychometric-test', /psychometric|assessment/],
    ['book-mentor', /mentor|counsel/],
    ['master-class', /master\s*class|personality video|career video/],
    ['scholarship', /scholarship/],
    ['career-library', /career\s*(library|archive)|infocentre|info centre/],
    ['abroad-consultancy', /abroad/],
    ['newsletter', /newsletter/],
];

function resolveActiveFeatures(activeItems = []) {
    const features = new Set();
    for (const item of activeItems) {
        const nameKey = getPlanIdFromSubscription(item);
        for (const feature of planFeatures[nameKey] || []) features.add(feature);
        const modules = Array.isArray(item?.plan?.modules) ? item.plan.modules : [];
        for (const module of modules) {
            const title = String(typeof module === 'string' ? module : module?.title || '').toLowerCase();
            if (!title) continue;
            for (const [feature, pattern] of moduleFeatureMatchers) {
                if (pattern.test(title)) features.add(feature);
            }
        }
    }
    return [...features];
}

function normalizeTestHistoryItems(items = []) {
    return items.map((item, index) => {
        const mapped = mapTestHistoryItem(item, index);
        const quizName = item?.quiz?.title || item?.quizName || item?.quiz_name || item?.testName || item?.test_name || mapped.title;
        const attemptedAtRaw = item?.attemptedAt || item?.attempted_at || item?.submittedAt || item?.submitted_at || item?.completedAt || item?.completed_at || item?.createdAt || item?.created_at || item?.date || "";
        const attemptedAt = formatDateLabel(attemptedAtRaw);
        const score = item?.score != null ? String(item.score) : item?.correctAnswers != null && item?.totalQuestions != null ? `${item.correctAnswers}/${item.totalQuestions}` : item?.marks != null ? String(item.marks) : mapped.score || '';

        return {
            ...mapped,
            title: quizName,
            quizName,
            score,
            attemptedAt,
            attemptedAtRaw,
        };
    });
}

function normalizeBookingItems(items = []) {
    return items.map((item, index) => {
        const mapped = mapBookingItem(item, index);
        const mentorFee = item?.mentor?.mentor_fees ?? item?.mentorFee ?? item?.fee ?? item?.amount ?? item?.payment?.amount ?? item?.price ?? item?.mentor?.fee ?? mapped.mentorFee ?? '';
        const timeSlot = item?.timeSlot || item?.slot || item?.payment?.timeSlot || mapped.timeSlot || mapped.time || '';
        const mentorName = item?.mentor?.name || item?.mentorName || item?.mentor?.fullName || item?.mentor?.mentorName || mapped.mentorName;

        return {
            ...mapped,
            mentorName,
            mentorFee,
            timeSlot,
            date: formatDateLabel(item?.date || item?.bookingDate || item?.appointmentDate || item?.scheduledAt || item?.slotDate || mapped.date),
        };
    });
}

function normalizeSubscriptionItems(items = []) {
    return items.map((item, index) => {
        const mapped = mapSubscriptionItem(item, index);
        const backendPlanId = item?.planId ?? item?.plan_id ?? item?.plan?.id ?? item?.plan?.planId ?? item?.plan?.plan_id ?? null;
        const subscriptionName = item?.plan?.name || item?.subscriptionName || item?.subscription_name || item?.planName || mapped.planName;
        const amount = item?.amount != null ? item.amount : item?.plan?.price != null ? item.plan.price : item?.price != null ? item.price : mapped.amount || '';
        const validity = formatValidityDays(item?.plan?.validity ?? item?.validity ?? item?.validityDays ?? item?.daysValid ?? item?.subscriptionValidity ?? mapped.validity);
        const expiryDate = formatDateLabel(item?.endDate || item?.expiryDate || item?.expiry_date || item?.validUntil || item?.renewalDate);

        return {
            ...mapped,
            backendPlanId: backendPlanId != null ? String(backendPlanId) : '',
            planName: subscriptionName,
            subscriptionName,
            amount,
            validity: validity || mapped.validity,
            expiryDate: expiryDate || mapped.expiryDate,
            price: amount !== '' ? `Rs ${amount}` : mapped.price,
        };
    });
}

function resolveActiveSubscriptionPlanIds(items = []) {
    return items
        .map((item) => {
        const backendPlanId = item?.backendPlanId ?? item?.planId ?? item?.plan_id ?? item?.plan?.id ?? item?.plan?.planId ?? item?.plan?.plan_id ?? '';
        const planName = String(item?.planName || item?.subscriptionName || item?.plan?.name || '').trim().toLowerCase();

        return [backendPlanId != null ? String(backendPlanId) : '', planName];
    })
        .flat()
        .filter(Boolean);
}

export function AppStateProvider({ children }) {
    const [activePlanId, setActivePlanIdState] = useState(null);
    const [profileEditRequestKey, setProfileEditRequestKey] = useState(0);
    const [promoMessage, setPromoMessage] = useState('');
    const [onboarding, setOnboarding] = useState(initialOnboardingState);
    const [userProfile, setUserProfile] = useState(initialUserProfile);
    const [preferences, setPreferences] = useState(initialPreferences);
    const [savedCareers, setSavedCareers] = useState(initialSavedCareers);
    const [testHistory, setTestHistory] = useState(initialTestHistory);
    const [bookings, setBookings] = useState(initialBookings);
    const [subscriptionRecords, setSubscriptionRecords] = useState([]);
    const [freeAccessUsage, setFreeAccessUsageState] = useState(initialFreeAccessUsage);
    const [activeSubscriptionPlanIds, setActiveSubscriptionPlanIds] = useState([]);
    const [activeFeatures, setActiveFeatures] = useState([]);
    const loadedUserIdRef = useRef('');
    const accessToken = useAuthStore((state) => state.accessToken);
    const refreshToken = useAuthStore((state) => state.refreshToken);
    const hasAuthenticatedSession = useAuthStore((state) => state.hasAuthenticatedSession);
    const user = useAuthStore((state) => state.user);
    const markAuthenticatedSession = useAuthStore((state) => state.markAuthenticatedSession);
    const [notifications, setNotifications] = useState(notificationItems);
    const [notificationsLoadFailed, setNotificationsLoadFailed] = useState(false);

    const refreshNotifications = useCallback(async () => {
        if (!accessToken || !hasAuthenticatedSession) return [];
        try {
            const items = await getNotifications();
            setNotifications(items);
            setNotificationsLoadFailed(false);
            return items;
        } catch (error) {
            setNotificationsLoadFailed(true);
            throw error;
        }
    }, [accessToken, hasAuthenticatedSession]);

    // Marks notifications read (all unread ones when no ids are given) and updates the badge at once.
    const markNotificationsAsRead = useCallback((ids) => {
        const wanted = ids ? new Set(ids.map(String)) : null;
        const toMark = notifications
            .filter((item) => item.unread && (!wanted || wanted.has(String(item.id))))
            .map((item) => item.id);
        if (!toMark.length) return;
        markNotificationsRead(toMark);
        const marked = new Set(toMark.map(String));
        setNotifications((current) => current.map((item) => (marked.has(String(item.id)) ? { ...item, unread: false } : item)));
    }, [notifications]);

    useEffect(() => {
        if ((accessToken || refreshToken) && !hasAuthenticatedSession) {
            markAuthenticatedSession();
        }

        if (!accessToken && refreshToken) {
            void ensureAccessToken().catch(() => {
                // The axios layer handles session cleanup on refresh failure.
            });
        }
    }, [accessToken, hasAuthenticatedSession, markAuthenticatedSession, refreshToken]);

    useEffect(() => {
        if (!accessToken || !hasAuthenticatedSession) {
            setNotifications(notificationItems);
            setNotificationsLoadFailed(false);
            return undefined;
        }

        void refreshNotifications().catch(() => {});
        return undefined;
    }, [accessToken, hasAuthenticatedSession, refreshNotifications]);

    const hasAccessToken = Boolean(accessToken);
    const sessionUserId = String(user?.id ?? user?._id ?? '');

    // Applies a fresh subscriptions response. Stable identity (only state setters / store reads),
    // so screens can safely list it in effect deps without re-fetching in a loop.
    const applySubscriptionItems = useCallback((items, userId) => {
        const userItems = items.filter((item) => {
            const itemUserId = item?.userId ?? item?.user_id ?? item?.user?.id ?? item?.user?._id;
            return !itemUserId || !userId || String(itemUserId) === userId;
        });
        const activeItems = userItems.filter((item) => String(item?.status || '').toLowerCase() === 'active');
        const ids = resolveActiveSubscriptionPlanIds(activeItems.map((item) => ({
            ...item,
            backendPlanId: item?.planId ?? item?.plan_id ?? item?.plan?.id ?? item?.plan?.planId ?? item?.plan?.plan_id ?? '',
        })));
        if (!ids.length && activeItems.length) {
            for (const item of activeItems) {
                const nameId = getPlanIdFromSubscription(item);
                if (nameId && !ids.includes(nameId)) ids.push(nameId);
            }
        }
        const normalized = normalizeSubscriptionItems(userItems);
        setSubscriptionRecords(normalized);
        setActiveSubscriptionPlanIds(ids);
        setActiveFeatures(resolveActiveFeatures(activeItems));
        setActivePlanIdState(ids[0] || null);
        return normalized;
    }, []);

    // Throws when the request fails (callers decide how to report it); the previous data is kept.
    const refreshSubscriptionData = useCallback(async () => {
        const authAtStart = useAuthStore.getState();
        if (!authAtStart.accessToken) return null;
        const userIdAtStart = String(authAtStart.user?.id ?? authAtStart.user?._id ?? '');
        const response = await getSubscriptions();
        const authNow = useAuthStore.getState();
        const userIdNow = String(authNow.user?.id ?? authNow.user?._id ?? '');
        if (!authNow.accessToken || userIdNow !== userIdAtStart) return null;
        return applySubscriptionItems(extractResponseItems(response), userIdAtStart);
    }, [applySubscriptionItems]);

    // Keyed on the signed-in user, not on the raw access token: the 15-minute token refresh must not
    // wipe the plan/test/booking data (paid users would briefly look unsubscribed).
    useEffect(() => {
        if (!hasAccessToken || !hasAuthenticatedSession) {
            loadedUserIdRef.current = '';
            clearPersistedAppState();
            setActivePlanIdState(null);
            setActiveSubscriptionPlanIds([]);
            setActiveFeatures([]);
            setSubscriptionRecords([]);
            setTestHistory(initialTestHistory);
            setBookings(initialBookings);
            setUserProfile(initialUserProfile);
            setOnboarding(initialOnboardingState);
            setSavedCareers(initialSavedCareers);
            setFreeAccessUsageState(initialFreeAccessUsage);
            setNotifications(notificationItems);
            setNotificationsLoadFailed(false);
            return undefined;
        }

        let isMounted = true;
        const requestUserId = sessionUserId;
        if (loadedUserIdRef.current !== requestUserId) {
            // A different account: never show the previous user's data while loading.
            setActivePlanIdState(null);
            setActiveSubscriptionPlanIds([]);
            setActiveFeatures([]);
            setSubscriptionRecords([]);
            setTestHistory(initialTestHistory);
            setBookings(initialBookings);
            if (loadedUserIdRef.current) {
                // Switched straight from another signed-in account ("Switch account", no logout in
                // between): also drop that account's locally kept profile, onboarding answers, saved
                // careers and free-preview usage. The profile is filled again from the server below.
                setUserProfile(mergeServerProfile(initialUserProfile, mapApiUserToProfile(useAuthStore.getState().user)));
                setOnboarding(initialOnboardingState);
                setSavedCareers(initialSavedCareers);
                setFreeAccessUsageState(initialFreeAccessUsage);
            }
        }

        const isStillCurrentUser = () => {
            const currentAuth = useAuthStore.getState();
            const currentUserId = String(currentAuth.user?.id ?? currentAuth.user?._id ?? '');
            return Boolean(currentAuth.accessToken) && currentUserId === requestUserId;
        };

        async function loadProfileSections() {
            const [testResponse, bookingResponse, subscriptionResponse, dashboardResponse] = await Promise.all([
                getTestHistory().catch(() => null),
                getMentorBookings().catch(() => null),
                getSubscriptions().catch(() => null),
                import('./api/authApi').then(({ getUserDashboard }) => getUserDashboard().catch(() => null)).catch(() => null),
            ]);

            if (!isMounted || !isStillCurrentUser()) return;
            loadedUserIdRef.current = requestUserId;

            const dashboardUser = extractDashboardUser(dashboardResponse);
            if (dashboardUser) {
                // Load the saved name/email/... from the server record (mapped to profile fields),
                // so the profile never depends on a stale or empty local copy.
                setUserProfile((current) => mergeServerProfile(current, mapApiUserToProfile(dashboardUser)));
            }

            // A failed request keeps whatever was already loaded instead of clearing it.
            if (testResponse !== null) {
                setTestHistory(normalizeTestHistoryItems(extractResponseItems(testResponse)));
            }
            if (bookingResponse !== null) {
                const bookingItems = extractResponseItems(bookingResponse);
                setBookings(bookingItems.length > 0 ? normalizeBookingItems(bookingItems) : initialBookings);
            }
            if (subscriptionResponse !== null) {
                applySubscriptionItems(extractResponseItems(subscriptionResponse), requestUserId);
            }
        }

        void loadProfileSections().catch(() => {
            // Keep the previously loaded data on unexpected failures.
        });

        return () => {
            isMounted = false;
        };
    }, [hasAccessToken, hasAuthenticatedSession, sessionUserId, applySubscriptionItems, refreshSubscriptionData]);

    const value = useMemo(() => ({
        activePlanId,
        hasActiveSubscription: activePlanId !== null,
        activeSubscriptionPlanIds,
        isCurrentSubscriptionPlan: (plan) => {
            if (!plan) {
                return false;
            }

            const candidateIds = [
                plan.apiId,
                plan.raw?.id,
                plan.id,
                plan.planId,
                plan.raw?.planId,
                plan.raw?.plan?.id,
                plan.raw?.plan?.planId,
                plan.raw?.plan?.plan_id,
            ]
                .map((value) => (value === null || value === undefined ? '' : String(value).trim()))
                .filter(Boolean);
            const currentCandidateIds = candidateIds.filter((id) => activeSubscriptionPlanIds.includes(id));
            const candidateNames = [
                plan.name,
                plan.planName,
                plan.subscriptionName,
                plan.raw?.plan?.name,
            ]
                .map((value) => String(value || '').trim().toLowerCase())
                .filter(Boolean);

            return currentCandidateIds.length > 0 ||
                candidateNames.some((name) => activeSubscriptionPlanIds.some((id) => String(id).trim().toLowerCase() === name));
        },
        onboarding,
       isUnlocked: (feature) => activeFeatures.includes(feature),
        activatePlan: (planId) => {
            // Active plan status comes only from the authenticated subscriptions API.
            // Payment completion triggers a fresh profile/subscription load.
        },
        refreshSubscriptionData,
        canAccessFreeDetail: (feature, itemKey) => {
            if (activeFeatures.includes(feature)) {
                return true;
            }
            const firstViewedItem = freeAccessUsage[feature];
            return firstViewedItem === null || firstViewedItem === itemKey;
        },
        registerFreeDetailAccess: (feature, itemKey) => setFreeAccessUsageState((current) => {
            if (activeFeatures.includes(feature)) {
                return current;
            }
            if (current[feature] !== null) {
                return current;
            }
            const nextState = {
                ...current,
                [feature]: itemKey,
            };
            persistAppState({
                activePlanId,
                freeAccessUsage: nextState,
            });
            return nextState;
        }),
        resetFreeDetailAccess: (feature) => setFreeAccessUsageState((current) => {
            const nextState = {
                ...current,
                [feature]: null,
            };
            persistAppState({
                activePlanId,
                freeAccessUsage: nextState,
            });
            return nextState;
        }),
        profileEditRequestKey,
        requestProfileEdit: () => setProfileEditRequestKey((current) => current + 1),
        promoMessage,
        showPromoMessage: (message) => setPromoMessage(message),
        clearPromoMessage: () => setPromoMessage(''),
        saveOnboarding: (data) => setOnboarding(data),
        userProfile,
        saveUserProfile: (data) => setUserProfile(data),
        preferences,
        updatePreferences: (data) => setPreferences((current) => ({
            ...current,
            ...data,
            notifications: {
                ...current.notifications,
                ...data.notifications,
            },
        })),
        toggleDarkMode: () => setPreferences((current) => ({ ...current, darkMode: !current.darkMode })),
        savedCareers,
        toggleSavedCareer: (career) => setSavedCareers((current) => current.includes(career) ? current.filter((item) => item !== career) : [...current, career]),
        testHistory,
        addTestHistory: (item) => setTestHistory((current) => {
            const filtered = current.filter((entry) => entry.id !== item.id);
            return [item, ...filtered];
        }),
        bookings,
        addBooking: (item) => setBookings((current) => {
            const filtered = current.filter((entry) => entry.id !== item.id);
            return [item, ...filtered];
        }),
        subscriptionRecords,
        notifications,
        refreshNotifications,
        markNotificationsAsRead,
        unreadNotificationsCount: notifications.filter((item) => item.unread).length,
        notificationsLoadFailed,
        freeAccessUsage,
  }), [activePlanId, activeFeatures, activeSubscriptionPlanIds, bookings, refreshSubscriptionData, freeAccessUsage, notifications, notificationsLoadFailed, onboarding, preferences, profileEditRequestKey, promoMessage, refreshNotifications, markNotificationsAsRead, savedCareers, subscriptionRecords, testHistory, userProfile]);
    return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}
export function useAppState() {
    const value = useContext(AppStateContext);
    if (!value) {
        throw new Error('useAppState must be used within AppStateProvider');
    }
    return value;
}
