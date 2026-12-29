import { useCallback } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { palette } from '../../src/careermap-data';

export default function DrawerProfileRedirect() {
  // On every visit: the page stays mounted, so a mount-only effect left the second visit loading forever.
  useFocusEffect(useCallback(() => {
    router.replace('/(drawer)/(tabs)/profile');
  }, []));

  return (
    <View className="flex-1 items-center justify-center bg-paper">
      <ActivityIndicator color={palette.primary} />
    </View>
  );
}
