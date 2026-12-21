
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

export default function OTPVerificationScreen() {
  const router = useRouter();
  const { email } = useLocalSearchParams<{ email?: string }>();

  const otpInputRef = useRef<TextInputInstance | null>(null);
  const verificationInFlight = useRef(false);
  const resendInFlight = useRef(false);

  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  const [resendCooldownEndsAt, setResendCooldownEndsAt] = useState(
    () => Date.now() + 30_000
  );

  const [resendCountdown, setResendCountdown] = useState(30);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    if (resendCountdown === 0) return;

    const timer = setTimeout(() => {
      setResendCountdown(
        Math.max(0, Math.ceil((resendCooldownEndsAt - Date.now()) / 1000))
      );
    }, 1000);

    return () => clearTimeout(timer);
  }, [resendCountdown, resendCooldownEndsAt]);

  const handleVerify = async (token: string) => {
    if (!email) {
      setErrorMessage(
        'The signup email is missing. Please return to account creation and try again.'
      );
      return;
    }

    if (token.length !== 6) return;

    if (verificationInFlight.current || resendInFlight.current) return;

    verificationInFlight.current = true;
    Keyboard.dismiss();
    setLoading(true);
    setErrorMessage('');
    setStatusMessage('');

    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: 'signup',
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      if (!data.session) {
        setErrorMessage(
          'A signed-in session was not returned. Please try again.'
        );
        return;
      }

      router.replace('/create-profile');
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Please check your internet connection and try again.'
      );
    } finally {
      verificationInFlight.current = false;
      setLoading(false);
    }
  };

  const handleChange = (value: string) => {
    const digits = value.replace(/[^0-9]/g, '').slice(0, 6);

    setOtp(digits);
    setErrorMessage('');
    setStatusMessage('');

    if (digits.length === 6 && !loading && !resending) {
      void handleVerify(digits);
    }
  };

  const handleResend = async () => {
    if (!email) {
      setErrorMessage(
        'The signup email is missing. Please return to account creation and try again.'
      );
      return;
    }

    if (
      resendCountdown > 0 ||
      Date.now() < resendCooldownEndsAt ||
      verificationInFlight.current ||
      resendInFlight.current
    ) {
      return;
    }

    resendInFlight.current = true;
    setResending(true);
    setResendCooldownEndsAt(Date.now() + 30_000);
    setResendCountdown(30);
    setErrorMessage('');
    setStatusMessage('');

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      setOtp('');
      setStatusMessage('A new verification code has been sent.');
      otpInputRef.current?.focus();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Please check your internet connection and try again.'
      );
    } finally {
      resendInFlight.current = false;
      setResending(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.content}>
            <Pressable
              style={styles.backButton}
              onPress={() => {
                Keyboard.dismiss();
                router.back();
              }}
            >
              <Text style={styles.backText}>‹</Text>
            </Pressable>

            <View style={styles.headingContainer}>
              <Text style={styles.title}>Verify your account</Text>

              <Text style={styles.subtitle}>
                Enter the 6-digit verification code sent to your email.
              </Text>

              <Text style={styles.expiryText}>
                This code expires in 60 minutes.
              </Text>
            </View>

            <View style={styles.otpInputWrapper}>
              <Pressable
                style={styles.otpContainer}
                onPress={() => otpInputRef.current?.focus()}
                accessibilityRole="button"
                accessibilityLabel="Enter six-digit verification code"
              >
                {Array.from({ length: 6 }).map((_, index) => (
                  <View
                    key={index}
                    style={[
                      styles.otpBox,
                      otp.length === index && styles.activeOtpBox,
                    ]}
                  >
                    <Text style={styles.otpDigit}>
                      {otp[index] || ''}
                    </Text>
                  </View>
                ))}
              </Pressable>

              <TextInput
                ref={otpInputRef}
                value={otp}
                onChangeText={handleChange}
                keyboardType="number-pad"
                style={styles.hiddenInput}
                caretHidden
                autoFocus
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="oneTimeCode"
                accessibilityLabel="Six-digit verification code"
                editable={!loading && !resending}
              />
            </View>

            {errorMessage ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {errorMessage}
              </Text>
            ) : null}

            {loading ? (
              <View style={styles.progressRow}>
                <ActivityIndicator size="small" color="#087E83" />
                <Text style={styles.progressText}>Verifying...</Text>
              </View>
            ) : null}

            {statusMessage ? (
              <Text style={styles.statusText}>{statusMessage}</Text>
            ) : null}

            <Pressable
              onPress={handleResend}
              disabled={loading || resending || resendCountdown > 0}
              style={({ pressed }) => [
                styles.resendButton,
                pressed && resendCountdown === 0 && styles.resendPressed,
              ]}
            >
              {resending ? (
                <Text style={styles.resendText}>
                  Sending a new code...
                </Text>
              ) : resendCountdown > 0 ? (
                <Text style={styles.resendText}>
                  Resend code in{' '}
                  <Text style={styles.resendHighlight}>
                    {resendCountdown}s
                  </Text>
                </Text>
              ) : (
                <Text style={styles.resendText}>
                  Didn&apos;t receive the code?{' '}
                  <Text style={styles.resendHighlight}>Resend</Text>
                </Text>
              )}
            </Pressable>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>TravelConnect</Text>
            <Text style={styles.footerSubtext}>
              Different Paths. One Connection.
            </Text>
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
  },

  content: {
    flex: 1,
    paddingHorizontal: 28,
    paddingTop: 20,
    paddingBottom: 25,
  },

  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  backText: {
    fontSize: 32,
    color: '#064F54',
    lineHeight: 36,
  },

  headingContainer: {
    marginTop: 55,
  },

  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#064F54',
  },

  subtitle: {
    fontSize: 14,
    color: '#536966',
    lineHeight: 22,
    marginTop: 12,
  },

  expiryText: {
    fontSize: 12,
    color: '#536966',
    marginTop: 7,
  },

  otpInputWrapper: {
    position: 'relative',
    marginTop: 45,
  },

  otpContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  hiddenInput: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 1,
    height: 1,
    opacity: 0,
  },

  otpBox: {
    width: 43,
    height: 54,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D9E1DC',
    alignItems: 'center',
    justifyContent: 'center',
  },

  activeOtpBox: {
    borderColor: '#087E83',
    borderWidth: 2,
  },

  otpDigit: {
    fontSize: 22,
    fontWeight: '700',
    color: '#064F54',
  },

  errorText: {
    color: '#C44738',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 12,
  },

  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },

  progressText: {
    color: '#087E83',
    fontSize: 12,
    fontWeight: '700',
  },

  statusText: {
    color: '#087E83',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
  },

  resendButton: {
    alignSelf: 'center',
    marginTop: 25,
    paddingVertical: 8,
  },

  resendPressed: {
    opacity: 0.7,
  },

  resendText: {
    textAlign: 'center',
    fontSize: 13,
    color: '#536966',
  },

  resendHighlight: {
    color: '#087E83',
    fontWeight: '700',
  },

  footer: {
    alignItems: 'center',
    paddingBottom: 25,
    paddingTop: 15,
  },

  footerText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#064F54',
  },

  footerSubtext: {
    fontSize: 11,
    color: '#536966',
    marginTop: 5,
  },
});
