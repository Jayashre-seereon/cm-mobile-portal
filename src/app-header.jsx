import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StatusBar, Text, View } from 'react-native';
import { router } from 'expo-router';
import { DrawerActions, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppState } from './app-state';
import { palette } from './careermap-data';
import { GlobalSearch } from './global-search';
import { createUserHistoryEntry, getApiErrorMessage, getSwitchAccounts, switchAccount } from './api/authApi';
import AccountPickerModal from './components/AccountPickerModal';
import { useAuthStore } from './store/auth-store';
import { mapApiUserToProfile } from './utils/auth';
import { removePushTokenFromBackend, syncPushTokenWithBackend } from './utils/pushNotifications';

export function AppHeader() {
  const { preferences, unreadNotificationsCount, saveUserProfile } = useAppState();
  const [searchOpen, setSearchOpen] = useState(false);
  // Set after a login that offered several accounts (same email / mobile).
  const switchToken = useAuthStore((state) => state.switchToken);
  const [switchChoice, setSwitchChoice] = useState(null);
  const [loadingSwitch, setLoadingSwitch] = useState(false);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const dark = preferences.darkMode;
  const backgroundColor = dark ? '#050505' : palette.background;

  // "Switch account": the same accounts as the login popup; picking one opens it.
  const openSwitchAccount = async () => {
    if (loadingSwitch) return;
    if (!useAuthStore.getState().switchToken) {
      Alert.alert('Switch account', 'Switch account works when your email or mobile number is used by more than one account. Log out and log in again with that email / mobile (or Mobile OTP) to see all your accounts here.');
      return;
    }
    try {
      setLoadingSwitch(true);
      const response = await getSwitchAccounts(useAuthStore.getState().switchToken);
      const accounts = response?.accounts || [];
      if (!accounts.some((account) => !account.current)) {
        Alert.alert('Switch account', 'There is no other account to switch to.');
        return;
      }
      setSwitchChoice({ accounts });
    } catch (error) {
      Alert.alert('Switch account', getApiErrorMessage(error, 'Could not load your accounts.'));
      // Switching expired (or the other accounts changed password): hide the button until next login.
      if (error?.response?.status === 400) useAuthStore.getState().setSwitchToken('');
    } finally {
      setLoadingSwitch(false);
    }
  };

  // This phone stops getting the current account's notifications first (while its session is still
  // valid). If the switch fails, the phone is registered for that account again.
  const switchTo = async (account) => {
    await removePushTokenFromBackend();
    try {
      return await switchAccount(useAuthStore.getState().switchToken, account.id);
    } catch (error) {
      void syncPushTokenWithBackend();
      throw error;
    }
  };

  // Same steps as a login: the new account's session, profile, notifications and home screen.
  const finishSwitch = (response) => {
    setSwitchChoice(null);
    const store = useAuthStore.getState();
    store.setTempToken('');
    store.setAccessToken(response.accessToken || '');
    store.setRefreshToken(response.refreshToken || '');
    store.setUser(response.user || null);
    store.setProfileIncomplete(Boolean(response?.profileIncomplete));
    store.setSwitchToken(response.switchToken || '');
    store.setPendingInstituteOnboarding(false);
    store.markAuthenticatedSession();

    void createUserHistoryEntry().catch((error) => {
      console.log('User history log failed', error?.response?.data || error?.message || error);
    });

    const profile = mapApiUserToProfile(response.user);
    if (profile) {
      saveUserProfile(profile);
    }

    void syncPushTokenWithBackend();
    router.replace('/(drawer)/(tabs)');
  };

  return (
    <>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={backgroundColor} />
      <View style={{ paddingTop: insets.top, backgroundColor }}>
      <View className={`h-[56px] flex-row items-center justify-between px-5 ${dark ? 'bg-[#050505]' : 'bg-paper'}`}>
        <View className="min-w-0 flex-1 flex-row items-center gap-3">
          <Pressable accessibilityLabel="Open menu" onPress={() => navigation.dispatch(DrawerActions.toggleDrawer())} className={`h-[40px] w-[40px] items-center justify-center rounded-[14px] border ${dark ? 'border-[#1a1a1a] bg-[#080808]' : 'border-line bg-card'}`}>
            <Ionicons name="menu" size={23} color={dark ? '#ffffff' : palette.text} />
          </Pressable>
          <Image source={require('../assets/images/logo_white.png')} resizeMode="contain" style={{ width: 64, height: 36 }} />
        </View>
        <View className="flex-row items-center gap-2">
          {/* Always shown; without other accounts from this login it explains how to get them. */}
          <Pressable accessibilityLabel="Switch account" disabled={loadingSwitch} className={`h-[40px] w-[40px] items-center justify-center rounded-[16px] border ${dark ? 'border-[#1a1a1a] bg-[#080808]' : 'border-line bg-card'}`} onPress={() => void openSwitchAccount()}>
              {loadingSwitch ? (
                <ActivityIndicator size="small" color={dark ? '#ffffff' : palette.primary} />
              ) : (
                <Ionicons name="people-outline" size={20} color={switchToken ? (dark ? '#ffffff' : palette.text) : palette.muted} />
              )}
            </Pressable>
          <Pressable accessibilityLabel="Search" className={`h-[40px] w-[40px] items-center justify-center rounded-[16px] border ${dark ? 'border-[#1a1a1a] bg-[#080808]' : 'border-line bg-card'}`} onPress={() => setSearchOpen(true)}>
            <Ionicons name="search" size={20} color={dark ? '#ffffff' : palette.text} />
          </Pressable>
          <Pressable accessibilityLabel="Notifications" className={`h-[40px] w-[40px] items-center justify-center rounded-[16px] border ${dark ? 'border-[#1a1a1a] bg-[#080808]' : 'border-line bg-card'}`} onPress={() => router.push('/(drawer)/notifications')}>
            <View className="items-center justify-center">
              <Ionicons name="notifications-outline" size={20} color={dark ? '#ffffff' : palette.text} />
              {unreadNotificationsCount > 0 ? <View className="absolute -right-2 -top-2 min-w-[18px] rounded-full bg-brand px-1 py-[1px]">
                <Text className="text-center text-[10px] font-extrabold text-white">{unreadNotificationsCount}</Text>
              </View> : null}
            </View>
          </Pressable>
        </View>
      </View>
      </View>
      <GlobalSearch visible={searchOpen} onClose={() => setSearchOpen(false)} />
      <AccountPickerModal
        choice={switchChoice}
        dark={dark}
        title="Switch account"
        description="Choose the account you want to use. You don't need to log in again."
        onSelect={switchTo}
        onLoggedIn={finishSwitch}
        onCancel={() => setSwitchChoice(null)}
      />
    </>
  );
}
