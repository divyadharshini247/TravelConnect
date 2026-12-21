
import { useLocalSearchParams, useRouter } from 'expo-router';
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

export default function LoginScreen() {
  const router = useRouter();

  const emailRef = useRef<any>(null);
  const passwordRef = useRef<any>(null);

  const { notice, noticeType, noticeId } = useLocalSearchParams<{
    notice?: string;
    noticeType?: string;
    noticeId?: string;
  }>();

  const loginInFlight = useRef(false);

  const routeNotice = typeof notice === 'string' ? notice : '';
  const routeNoticeKey = `${noticeType ?? ''}:${noticeId ?? ''}:${routeNotice}`;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [formFeedback, setFormFeedback] = useState('');
  const [formFeedbackIsError, setFormFeedbackIsError] = useState(true);

  const [dismissedNoticeKey, setDismissedNoticeKey] = useState<string | null>(
    null
  );

  const showRouteNotice =
    Boolean(routeNotice) && dismissedNoticeKey !== routeNoticeKey;

  const visibleFeedback = showRouteNotice ? routeNotice : formFeedback;

  const visibleFeedbackIsError = showRouteNotice
    ? noticeType !== 'success'
    : formFeedbackIsError;

  const clearFormFeedback = () => {
    setFormFeedback('');

    if (routeNotice) {
      setDismissedNoticeKey(routeNoticeKey);
    }
  };

  const handleLogin = async () => {
    const missingEmail = !email.trim();
    const missingPassword = !password;

    clearFormFeedback();
    setFormFeedbackIsError(true);

    setEmailError(missingEmail ? 'Enter your email address.' : '');
    setPasswordError(missingPassword ? 'Enter your password.' : '');

    if (missingEmail || missingPassword) {
      if (missingEmail) {
        emailRef.current?.focus();
      } else {
        passwordRef.current?.focus();
      }
      return;
    }

    if (loading || loginInFlight.current) return;

    loginInFlight.current = true;
    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        setFormFeedback(error.message);
        return;
      }

      if (!data.user) {
        setFormFeedback('Unable to retrieve your account. Please try again.');
        return;
      }

      router.replace('/(tabs)');
    } catch (error) {
      setFormFeedback(
        error instanceof Error
          ? error.message
          : 'Please check your internet connection and try again.'
      );
    } finally {
      loginInFlight.current = false;
      setLoading(false);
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
          <View style={styles.header}>
            <Pressable
              onPress={() => router.back()}
              style={styles.backButton}
            >
              <Text style={styles.backIcon}>‹</Text>
            </Pressable>

            <Text style={styles.brand}>TravelConnect</Text>

            <View style={styles.headerSpace} />
          </View>

          <View style={styles.headingSection}>
            <Text style={styles.eyebrow}>YOUR JOURNEY CONTINUES</Text>

            <Text style={styles.heading}>Welcome Back.</Text>

            <Text style={styles.subtitle}>
              Sign in with your email to reconnect.
            </Text>
          </View>

          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>Email Address</Text>

              <TextInput
                ref={emailRef}
                style={styles.input}
                placeholder="Enter your email address"
                placeholderTextColor="#8A9995"
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  setEmailError('');
                  clearFormFeedback();
                  setFormFeedbackIsError(true);
                }}
                autoCapitalize="none"
                keyboardType="email-address"
                autoCorrect={false}
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
              />

              {emailError ? (
                <Text style={styles.inlineError}>{emailError}</Text>
              ) : null}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Password</Text>

              <View style={styles.passwordContainer}>
                <TextInput
                  ref={passwordRef}
                  style={styles.passwordInput}
                  placeholder="Enter your password"
                  placeholderTextColor="#8A9995"
                  value={password}
                  onChangeText={(value) => {
                    setPassword(value);
                    setPasswordError('');
                    clearFormFeedback();
                    setFormFeedbackIsError(true);
                  }}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                />

                <Pressable
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.eyeButton}
                >
                  <Text style={styles.eyeText}>
                    {showPassword ? 'HIDE' : 'SHOW'}
                  </Text>
                </Pressable>
              </View>

              {passwordError ? (
                <Text style={styles.inlineError}>{passwordError}</Text>
              ) : null}
            </View>

            <Pressable
              style={styles.forgotButton}
              onPress={() => router.push('/forgot-password')}
            >
              <Text style={styles.forgotText}>
                Forgot Password?
              </Text>
            </Pressable>

            {visibleFeedback ? (
              <Text
                accessibilityRole="alert"
                style={[
                  styles.formFeedback,
                  !visibleFeedbackIsError && styles.infoFeedback,
                ]}
              >
                {visibleFeedback}
              </Text>
            ) : null}

            <Pressable
              style={[
                styles.loginButton,
                loading && { opacity: 0.6 },
              ]}
              onPress={handleLogin}
              disabled={loading}
            >
              <Text style={styles.loginButtonText}>
                {loading ? 'Logging In...' : 'Log In'}
              </Text>

              {!loading && (
                <Text style={styles.arrow}>→</Text>
              )}
            </Pressable>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>
              New to TravelConnect?
            </Text>

            <Pressable
              onPress={() => router.push('/create-account' as any)}
            >
              <Text style={styles.createAccount}>
                Create Account
              </Text>
            </Pressable>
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
    fontSize: 34,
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

  passwordContainer: {
    height: 56,
    borderWidth: 1,
    borderColor: '#D9E1DC',
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },

  passwordInput: {
    flex: 1,
    height: '100%',
    paddingHorizontal: 16,
    fontSize: 14,
    color: '#263B3B',
  },

  eyeButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },

  eyeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#087E83',
    letterSpacing: 0.5,
  },

  forgotButton: {
    alignSelf: 'flex-end',
    marginTop: -5,
    marginBottom: 8,
  },

  forgotText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#087E83',
  },

  inlineError: {
    color: '#C44738',
    fontSize: 12,
    marginTop: -4,
  },

  formFeedback: {
    color: '#C44738',
    fontSize: 12,
    lineHeight: 18,
    marginTop: -10,
  },

  infoFeedback: {
    color: '#087E83',
  },

  loginButton: {
    height: 56,
    backgroundColor: '#087E83',
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    position: 'relative',
  },

  loginButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },

  arrow: {
    position: 'absolute',
    right: 20,
    fontSize: 22,
    color: '#FFFFFF',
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

  createAccount: {
    fontSize: 14,
    fontWeight: '800',
    color: '#087E83',
  },
});
