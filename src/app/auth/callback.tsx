
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../lib/supabase';

export default function AuthCallbackScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string; flow?: string }>();
  const [message, setMessage] = useState('Verifying your email...');
  const [errorMessage, setErrorMessage] = useState('');
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    const verifyEmail = async () => {
      const code = params.code;
      const isRecovery = params.flow === 'recovery';

      if (!code || typeof code !== 'string') {
        setMessage(
          isRecovery
            ? 'Recovery link could not be verified.'
            : 'Email link could not be verified.'
        );
        setErrorMessage(
          isRecovery
            ? 'This link may have expired. Request a new password reset email and try again.'
            : 'This link may have expired. Please try signing up again.'
        );
        return;
      }

      try {
        const { error } = await supabase.auth.exchangeCodeForSession(code);

        if (error) {
          setMessage(
            isRecovery
              ? 'Recovery link could not be verified.'
              : 'Email verification failed.'
          );
          setErrorMessage(
            isRecovery
              ? 'This link may have expired. Request a new password reset email and try again.'
              : 'This link may have expired. Please request a new confirmation email.'
          );
          return;
        }

        if (isRecovery) {
          setMessage('Recovery link verified. Choose a new password.');
          router.replace('/reset-password');
        } else {
          setMessage('Email verified! Opening your profile...');
          router.replace('/create-profile');
        }
      } catch {
        setMessage(
          isRecovery
            ? 'Recovery link could not be verified.'
            : 'Email verification failed.'
        );
        setErrorMessage(
          isRecovery
            ? 'Please check your connection and request a new password reset email if needed.'
            : 'Please check your connection and try the confirmation link again.'
        );
      }
    };

    void verifyEmail();
  }, [params.code, params.flow, router]);

  return (
    <View style={styles.container}>
      {errorMessage ? null : <ActivityIndicator size="large" color="#087E83" />}
      <Text style={styles.title}>{message}</Text>
      {errorMessage ? (
        <Text style={styles.error}>{errorMessage}</Text>
      ) : (
        <Text style={styles.subtitle}>Please wait a moment.</Text>
      )}
      {errorMessage ? (
        <Text
          accessibilityRole="link"
          onPress={() =>
            router.replace(
              params.flow === 'recovery' ? '/forgot-password' : '/create-account'
            )
          }
          style={styles.action}
        >
          {params.flow === 'recovery'
            ? 'Request another reset link'
            : 'Return to account creation'}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F5EF',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
  },
  title: {
    color: '#087E83',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 20,
  },
  subtitle: {
    color: '#536966',
    fontSize: 14,
    marginTop: 10,
  },
  error: {
    color: '#C0392B',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 12,
  },
  action: {
    color: '#087E83',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 18,
  },
});
