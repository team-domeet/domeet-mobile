import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { MemberSessionProvider } from '@/features/auth/member-session';
import { SignupSessionProvider } from '@/features/auth/signup-session';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      <SignupSessionProvider>
        <MemberSessionProvider>
          <Stack screenOptions={{ headerShown: false }} />
        </MemberSessionProvider>
      </SignupSessionProvider>
    </ThemeProvider>
  );
}
