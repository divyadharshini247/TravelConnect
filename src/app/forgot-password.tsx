import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { useRef, useState } from 'react';
import {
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

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const requestInFlight = useRef(false);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [feedbackIsError, setFeedbackIsError] = useState(true);
  const [loading, setLoading] = useState(false);

  const handleSendResetLink = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setEmailError('Enter a valid email address.');
      setFeedback('');
      return;
    }

    setEmailError('');
    if (requestInFlight.current) return;

    requestInFlight.current = true;
    setLoading(true);
    setFeedback('');

    try {
      const redirectTo = Linking.createURL('auth/callback', {
        queryParams: { flow: 'recovery' },
      });
      const { error } = await supabase.auth.resetPasswordForEmail(
        normalizedEmail,
        { redirectTo }
      );

      if (error) {
        setFeedback(error.message);
        setFeedbackIsError(true);
        return;
      }

      setFeedback(
        'If an account exists for this email, a password reset link is on its way. Check your inbox and spam folder.'
      );
      setFeedbackIsError(false);
    } catch (error) {
      setFeedback(
        error instanceof Error
          ? error.message
          : 'Unable to send the reset email. Check your connection and try again.'
      );
      setFeedbackIsError(true);
    } finally {
      requestInFlight.current = false;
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
              onPress={() => router.back()}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Text style={styles.backIcon}>‹</Text>
            </Pressable>
            <Text style={styles.brand}>TravelConnect</Text>
            <View style={styles.headerSpace} />
          </View>

          <View style={styles.headingSection}>
            <Text style={styles.eyebrow}>ACCOUNT ACCESS</Text>
            <Text style={styles.heading}>Reset your password.</Text>
            <Text style={styles.subtitle}>
              Enter the email address linked to your account. We&apos;ll send
              you a secure link to choose a new password.
            </Text>
          </View>

          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>Email Address</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter your email address"
                placeholderTextColor="#8A9995"
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  setEmailError('');
                  setFeedback('');
                  setFeedbackIsError(true);
                }}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                editable={!loading}
                returnKeyType="send"
                onSubmitEditing={() => void handleSendResetLink()}
              />
              {emailError ? (
                <Text accessibilityRole="alert" style={styles.inlineError}>
                  {emailError}
                </Text>
              ) : null}
            </View>

            {feedback ? (
              <Text
                accessibilityRole={feedbackIsError ? 'alert' : 'text'}
                style={[
                  styles.feedback,
                  !feedbackIsError && styles.successFeedback,
                ]}
              >
                {feedback}
              </Text>
            ) : null}

            <Pressable
              style={[styles.primaryButton, loading && styles.disabledButton]}
              onPress={() => void handleSendResetLink()}
              disabled={loading}
              accessibilityRole="button"
            >
              <Text style={styles.primaryButtonText}>
                {loading ? 'Sending...' : 'Send Reset Link'}
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() => router.replace('/login')}
            style={styles.footer}
            accessibilityRole="button"
          >
            <Text style={styles.footerText}>Remember your password?</Text>
            <Text style={styles.footerLink}>Log In</Text>
          </Pressable>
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
    marginBottom: 38,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    color: '#087E83',
    marginBottom: 13,
  },
  heading: {
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '900',
    color: '#064F54',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 23,
    color: '#536966',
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
  successFeedback: {
    color: '#087E83',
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
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 'auto',
    paddingTop: 55,
    gap: 5,
  },
  footerText: {
    fontSize: 14,
    color: '#536966',
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '800',
    color: '#087E83',
  },
});
