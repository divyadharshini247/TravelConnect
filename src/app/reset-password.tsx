import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const submitInFlight = useRef(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [checkingSession, setCheckingSession] = useState(true);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;

    const checkRecoverySession = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!active) return;

        if (error || !data.session) {
          setFeedback(
            'This password reset link is invalid or expired. Request a new reset email to continue.'
          );
          return;
        }

        setRecoveryReady(true);
      } catch {
        if (active) {
          setFeedback(
            'Unable to verify your reset session. Please request a new reset email and try again.'
          );
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    };

    void checkRecoverySession();
    return () => {
      active = false;
    };
  }, []);

  const handleResetPassword = async () => {
    const nextPasswordError = !password
      ? 'Enter a new password.'
      : password.length < 8
        ? 'Use at least 8 characters for your password.'
        : '';
    const nextConfirmationError = !confirmPassword
      ? 'Confirm your new password.'
      : password !== confirmPassword
        ? 'The passwords do not match.'
        : '';

    setPasswordError(nextPasswordError);
    setConfirmPasswordError(nextConfirmationError);
    setFeedback('');

    if (nextPasswordError || nextConfirmationError || !recoveryReady) return;
    if (submitInFlight.current) return;

    submitInFlight.current = true;
    setLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setFeedback(error.message);
        return;
      }

      let loginNotice = 'Your password was updated. Sign in with your new password.';
      try {
        const { error: signOutError } = await supabase.auth.signOut({
          scope: 'local',
        });
        if (signOutError) {
          loginNotice =
            'Your password was updated. Sign in with your new password; this device may still have an active session.';
        }
      } catch {
        loginNotice =
          'Your password was updated. Sign in with your new password; this device may still have an active session.';
      }

      router.replace({
        pathname: '/login',
        params: {
          notice: loginNotice,
          noticeType: 'success',
          noticeId: String(Date.now()),
        },
      });
    } catch (error) {
      setFeedback(
        error instanceof Error
          ? error.message
          : 'Unable to update your password. Check your connection and try again.'
      );
    } finally {
      submitInFlight.current = false;
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Pressable
              onPress={() => router.replace('/login')}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Return to login"
            >
              <Text style={styles.backIcon}>‹</Text>
            </Pressable>
            <Text style={styles.brand}>TravelConnect</Text>
            <View style={styles.headerSpace} />
          </View>

          <View style={styles.headingSection}>
            <Text style={styles.eyebrow}>SECURE YOUR ACCOUNT</Text>
            <Text style={styles.heading}>Choose a new password.</Text>
            <Text style={styles.subtitle}>
              Create a password with at least 8 characters.
            </Text>
          </View>

          {checkingSession ? (
            <View style={styles.statusRow}>
              <ActivityIndicator size="small" color="#087E83" />
              <Text style={styles.statusText}>Verifying reset link...</Text>
            </View>
          ) : null}

          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>New Password</Text>
              <TextInput
                style={styles.input}
                placeholder="At least 8 characters"
                placeholderTextColor="#8A9995"
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  setPasswordError('');
                  setFeedback('');
                }}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                textContentType="newPassword"
                editable={recoveryReady && !loading}
                returnKeyType="next"
              />
              {passwordError ? (
                <Text accessibilityRole="alert" style={styles.inlineError}>
                  {passwordError}
                </Text>
              ) : null}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Confirm New Password</Text>
              <TextInput
                style={styles.input}
                placeholder="Re-enter your new password"
                placeholderTextColor="#8A9995"
                value={confirmPassword}
                onChangeText={(value) => {
                  setConfirmPassword(value);
                  setConfirmPasswordError('');
                  setFeedback('');
                }}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                textContentType="newPassword"
                editable={recoveryReady && !loading}
                returnKeyType="done"
                onSubmitEditing={() => void handleResetPassword()}
              />
              {confirmPasswordError ? (
                <Text accessibilityRole="alert" style={styles.inlineError}>
                  {confirmPasswordError}
                </Text>
              ) : null}
            </View>

            {feedback ? (
              <Text accessibilityRole="alert" style={styles.feedback}>
                {feedback}
              </Text>
            ) : null}

            {!recoveryReady && !checkingSession ? (
              <Pressable
                onPress={() => router.replace('/forgot-password')}
                style={styles.secondaryButton}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryButtonText}>
                  Request a new reset link
                </Text>
              </Pressable>
            ) : (
              <Pressable
                style={[
                  styles.primaryButton,
                  (loading || checkingSession) && styles.disabledButton,
                ]}
                onPress={() => void handleResetPassword()}
                disabled={loading || checkingSession || !recoveryReady}
                accessibilityRole="button"
              >
                <Text style={styles.primaryButtonText}>
                  {loading ? 'Updating...' : 'Update Password'}
                </Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F5EF',
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingBottom: 30,
  },
  header: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    width: 42,
    height: 42,
    justifyContent: 'center',
  },
  backIcon: {
    fontSize: 38,
    color: '#064F54',
    lineHeight: 42,
  },
  brand: {
    fontSize: 18,
    fontWeight: '900',
    color: '#064F54',
  },
  headerSpace: {
    width: 42,
  },
  headingSection: {
    marginTop: 65,
    marginBottom: 32,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    color: '#087E83',
    marginBottom: 13,
  },
  heading: {
    fontSize: 31,
    lineHeight: 39,
    fontWeight: '900',
    color: '#064F54',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 23,
    color: '#536966',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 20,
  },
  statusText: {
    color: '#087E83',
    fontSize: 13,
    fontWeight: '700',
  },
  form: {
    width: '100%',
    gap: 20,
  },
  field: {
    gap: 10,
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    color: '#064F54',
  },
  input: {
    height: 56,
    borderWidth: 1,
    borderColor: '#D9E1DC',
    borderRadius: 13,
    paddingHorizontal: 16,
    fontSize: 14,
    color: '#263B3B',
    backgroundColor: '#FFFFFF',
  },
  inlineError: {
    color: '#C44738',
    fontSize: 12,
    marginTop: -4,
  },
  feedback: {
    color: '#C44738',
    fontSize: 12,
    lineHeight: 18,
    marginTop: -8,
  },
  primaryButton: {
    height: 56,
    backgroundColor: '#087E83',
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  disabledButton: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  secondaryButton: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: '#087E83',
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#087E83',
    fontSize: 14,
    fontWeight: '800',
  },
});
