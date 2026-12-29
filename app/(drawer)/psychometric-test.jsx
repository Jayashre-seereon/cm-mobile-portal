import { useCallback } from 'react';
import { ActivityIndicator, SafeAreaView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useAppState } from '../../src/app-state';
import { palette } from '../../src/careermap-data';

export default function PsychometricTestScreen() {
  const { preferences } = useAppState();

  // On every visit: the page stays mounted, so a mount-only effect left the second visit loading forever.
  useFocusEffect(useCallback(() => {
    router.replace('/(drawer)/(tabs)/assessment');
  }, []));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: preferences.darkMode ? '#070709' : palette.background }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={palette.primary} />
        <Text style={{ marginTop: 12, color: preferences.darkMode ? '#ffffff' : palette.text, fontWeight: '700' }}>
          Loading Psychometric Assessment...
        </Text>
      </View>
    </SafeAreaView>
  );
}
