
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { DiscoveryProvider } from '../context/DiscoveryContext';
import { ThemeProvider } from '../context/ThemeContext';

export default function RootLayout() {
  return (
    <ThemeProvider>
      <DiscoveryProvider>
        <>
          <StatusBar style="auto" />

          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="login" />
            <Stack.Screen name="forgot-password" />
            <Stack.Screen name="reset-password" />
            <Stack.Screen name="create-account" />
            <Stack.Screen name="otp-verification" />
            <Stack.Screen name="create-profile" />
            <Stack.Screen name="edit-profile" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="notifications" />
            <Stack.Screen name="chat" />
            <Stack.Screen name="auth/callback" />
          </Stack>
        </>
      </DiscoveryProvider>
    </ThemeProvider>
  );
}
