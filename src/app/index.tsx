
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import {
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { supabase } from '../lib/supabase';

const COLORS = {
  background: '#F7F5EF',
  teal: '#087E83',
  deepOcean: '#064F54',
  muted: '#536966',
};

export default function SplashScreen() {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      const openInitialRoute = async () => {
        try {
          const { data, error } = await supabase.auth.getSession();

          if (!active) return;

          if (error) {
            router.replace({
              pathname: '/login',
              params: { notice: error.message },
            });
            return;
          }

          router.replace(data.session ? '/(tabs)' : '/login');
        } catch (error) {
          if (!active) return;

          router.replace({
            pathname: '/login',
            params: {
              notice:
                error instanceof Error
                  ? error.message
                  : 'Please sign in again to continue.',
            },
          });
        }
      };

      void openInitialRoute();
    }, 3000);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [router]);

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      <Image
        source={require('../../assets/travelconnect-logo.webp')}
        style={styles.logo}
        resizeMode="contain"
      />

      <Text style={styles.appName}>TravelConnect</Text>

      <Text style={styles.tagline}>
        Different Paths. One Connection.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 30,
  },

  logo: {
    width: 180,
    height: 180,
    marginBottom: 20,
  },

  appName: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.deepOcean,
    letterSpacing: 0.5,
  },

  tagline: {
    marginTop: 10,
    fontSize: 14,
    color: COLORS.muted,
    letterSpacing: 0.5,
    textAlign: 'center',
  },
});
