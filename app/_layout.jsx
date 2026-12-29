import '../global.css';
import { Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useFonts } from 'expo-font';
import * as Updates from 'expo-updates';
import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_800ExtraBold,
  Poppins_900Black,
} from '@expo-google-fonts/poppins';
import { AppStateProvider, useAppState } from '../src/app-state';
import { BackNavigation } from '../src/back-navigation';
import { CareerBeeAssistant } from '../src/career-bee-assistant';
function UpdateAutoApply() {
    const { isUpdatePending } = Updates.useUpdates();

    useEffect(() => {
      console.info('[EAS OTA]', JSON.stringify({
        enabled: Updates.isEnabled,
        channel: Updates.channel,
        runtimeVersion: Updates.runtimeVersion,
        updateId: Updates.updateId,
      }));
    }, []);

    // A downloaded update is NOT applied with reloadAsync() while the app is running: a reload in the
    // middle of a Razorpay checkout (or between checkout and payment verification, or while the user is
    // in a UPI app) would drop the pending verify call, and it would also wipe in-progress assessments
    // and forms. expo-updates launches the downloaded bundle automatically on the next cold start.
    useEffect(() => {
      if (!Updates.isEnabled || __DEV__ || !isUpdatePending) return;
      console.info('[EAS OTA] Update downloaded; it will be applied on the next app start.');
    }, [isUpdatePending]);

    return null;
}

function RootNavigator() {
    const { preferences } = useAppState();
    const segments = useSegments();
    const showAssistant = segments[0] === '(drawer)';

    return (<>
      {Platform.OS !== 'web' ? <UpdateAutoApply /> : null}
      <BackNavigation />
      <StatusBar style={preferences.darkMode ? 'light' : 'dark'}/>
      <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
        <Stack.Screen name="index"/>
        <Stack.Screen name="auth-entry"/>
        <Stack.Screen name="onboarding"/>
        <Stack.Screen name="login"/>
        <Stack.Screen name="signup"/>
        <Stack.Screen name="otp-verify"/>
        <Stack.Screen name="profile-setup"/>
        <Stack.Screen name="promo"/>
        <Stack.Screen name="forgot-password"/>
        <Stack.Screen name="reset-password"/>
        <Stack.Screen name="checkout"/>
        <Stack.Screen name="payment-success" options={{ gestureEnabled: false }}/>
        {/* No swipe back (iOS) from the logged-in app to the login screens under it. */}
        <Stack.Screen name="(drawer)" options={{ gestureEnabled: false }}/>
      </Stack>
      <CareerBeeAssistant hidden={!showAssistant}/>
    </>);
}
export default function RootLayout() {
    const [fontsLoaded] = useFonts({
      Poppins_400Regular,
      Poppins_500Medium,
      Poppins_600SemiBold,
      Poppins_700Bold,
      Poppins_800ExtraBold,
      Poppins_900Black,
    });
    if (!fontsLoaded) return null;
    return (<AppStateProvider>
      <RootNavigator />
    </AppStateProvider>);
}
