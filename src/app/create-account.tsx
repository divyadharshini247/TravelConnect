
import { useRouter } from 'expo-router';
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

export default function CreateAccountScreen() {
  const router = useRouter();
  const signupInFlight = useRef(false);

  const [username, setUsername] = useState('');
  const [realName, setRealName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [usernameError, setUsernameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [formFeedback, setFormFeedback] = useState('');

  const handleContinue = async () => {
    const trimmedUsername = username.trim().replace(/^@/, '').toLowerCase();
    const normalizedEmail = email.trim().toLowerCase();

    if (!trimmedUsername) {
      setUsernameError('Please enter a username or nickname.');
      return;
    }

    setUsernameError('');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setEmailError('Please enter a valid email address.');
      return;
    }

    setEmailError('');

    if (password.length < 8) {
      setPasswordError('Use at least 8 characters for your password.');
      return;
    }

    setPasswordError('');

    if (loading || signupInFlight.current) return;

    setFormFeedback('');
    signupInFlight.current = true;
    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            username: trimmedUsername,
            display_name: realName.trim(),
          },
        },
      });

      if (error) {
        setFormFeedback(error.message);
        return;
      }

      if (!data.user) {
        setFormFeedback(
          'Supabase did not return an account. Please try again.'
        );
        return;
      }

      if (data.session) {
        router.replace('/create-profile');
      } else {
        router.push({
          pathname: '/otp-verification',
          params: { email: normalizedEmail },
        });
      }
    } catch (error) {
      setFormFeedback(
        error instanceof Error
          ? error.message
          : 'Please check your internet connection and try again.'
      );
    } finally {
      signupInFlight.current = false;
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        enabled
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Pressable onPress={() => router.back()}>
              <Text style={styles.backIcon}>‹</Text>
            </Pressable>

            <Text style={styles.brand}>TravelConnect</Text>

            <Text style={styles.stepText}>01 / 02</Text>
          </View>

          <View style={styles.headingSection}>
            <Text style={styles.eyebrow}>JOIN THE COMMUNITY</Text>

            <Text style={styles.heading}>Create your account.</Text>

            <Text style={styles.subtitle}>
              Your journey to meaningful connections starts here.
            </Text>
          </View>

          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>Username or nickname</Text>

              <TextInput
                style={styles.input}
                placeholder="@abc_xyz"
                placeholderTextColor="#8A9995"
                value={username}
                onChangeText={(value) => {
                  setUsername(value);
                  setUsernameError('');
                  setFormFeedback('');
                }}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={30}
                returnKeyType="next"
              />

              {usernameError ? (
                <Text style={styles.inlineError}>{usernameError}</Text>
              ) : null}
            </View>

            <View style={styles.field}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Real name</Text>
                <Text style={styles.optional}>OPTIONAL</Text>
              </View>

              <TextInput
                style={styles.input}
                placeholder="Your real name"
                placeholderTextColor="#8A9995"
                value={realName}
                onChangeText={setRealName}
                autoCapitalize="words"
                returnKeyType="next"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Email Address</Text>

              <TextInput
                style={styles.input}
                placeholder="abc@example.com"
                placeholderTextColor="#8A9995"
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  setEmailError('');
                  setFormFeedback('');
                }}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                returnKeyType="next"
              />

              {emailError ? (
                <Text style={styles.inlineError}>{emailError}</Text>
              ) : null}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Create password</Text>

              <View style={styles.passwordContainer}>
                <TextInput
                  style={styles.passwordInput}
                  placeholder="At least 8 characters"
                  placeholderTextColor="#8A9995"
                  value={password}
                  onChangeText={(value) => {
                    setPassword(value);
                    setPasswordError('');
                    setFormFeedback('');
                  }}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={handleContinue}
                />

                <Pressable
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.showButton}
                >
                  <Text style={styles.showText}>
                    {showPassword ? 'HIDE' : 'SHOW'}
                  </Text>
                </Pressable>
              </View>

              <Text style={styles.passwordHint}>
                Use at least 8 characters for your password.
              </Text>

              {passwordError ? (
                <Text style={styles.inlineError}>{passwordError}</Text>
              ) : null}
            </View>

            {formFeedback ? (
              <Text accessibilityRole="alert" style={styles.formFeedback}>
                {formFeedback}
              </Text>
            ) : null}

            <View style={styles.privacyNotice}>
              <Text style={styles.privacyIcon}>◇</Text>

              <View style={styles.privacyContent}>
                <Text style={styles.privacyTitle}>
                  Your privacy matters
                </Text>

                <Text style={styles.privacyText}>
                  Nearby Discovery is OFF by default. You decide when
                  to make yourself discoverable.
                </Text>
              </View>
            </View>

            <Pressable
              style={[
                styles.continueButton,
                loading && { opacity: 0.65 },
              ]}
              onPress={handleContinue}
              disabled={loading}
            >
              <Text style={styles.continueText}>
                {loading ? 'Creating Account...' : 'Continue to Verification'}
              </Text>

              <Text style={styles.arrow}>→</Text>
            </Pressable>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>
              Already have an account?
            </Text>

            <Pressable
              onPress={() => router.replace('/login' as any)}
            >
              <Text style={styles.loginLink}>Log In</Text>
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
    paddingTop: 12,
    paddingBottom: 28,
  },

  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  backIcon: {
    fontSize: 34,
    lineHeight: 38,
    color: '#064F54',
  },

  brand: {
    fontSize: 18,
    fontWeight: '900',
    color: '#064F54',
    letterSpacing: 0.3,
  },

  stepText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#087E83',
  },

  headingSection: {
    marginTop: 38,
    marginBottom: 28,
  },

  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    color: '#087E83',
    marginBottom: 12,
  },

  heading: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '900',
    color: '#064F54',
    marginBottom: 10,
  },

  subtitle: {
    fontSize: 14,
    lineHeight: 22,
    color: '#536966',
  },

  form: {
    gap: 18,
  },

  field: {
    gap: 9,
  },

  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  label: {
    fontSize: 14,
    fontWeight: '700',
    color: '#064F54',
  },

  optional: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#71817D',
  },

  input: {
    width: '100%',
    height: 54,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D9E1DC',
    borderRadius: 13,
    paddingHorizontal: 16,
    fontSize: 14,
    color: '#263B3B',
  },

  passwordContainer: {
    height: 54,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D9E1DC',
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },

  passwordInput: {
    flex: 1,
    height: '100%',
    paddingHorizontal: 16,
    fontSize: 14,
    color: '#263B3B',
  },

  showButton: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },

  showText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#087E83',
    letterSpacing: 0.5,
  },

  passwordHint: {
    fontSize: 11,
    color: '#71817D',
  },

  inlineError: {
    color: '#C44738',
    fontSize: 12,
    marginTop: -3,
  },

  formFeedback: {
    color: '#C44738',
    fontSize: 12,
    lineHeight: 18,
    marginTop: -10,
  },

  privacyNotice: {
    backgroundColor: '#D8E9E4',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#D9E1DC',
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  privacyIcon: {
    fontSize: 30,
    color: '#087E83',
  },

  privacyContent: {
    flex: 1,
    gap: 4,
  },

  privacyTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#064F54',
  },

  privacyText: {
    fontSize: 12,
    lineHeight: 18,
    color: '#536966',
  },

  continueButton: {
    width: '100%',
    minHeight: 56,
    backgroundColor: '#087E83',
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    position: 'relative',
    marginTop: 3,
  },

  continueText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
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
    gap: 5,
    marginTop: 'auto',
    paddingTop: 35,
  },

  footerText: {
    fontSize: 13,
    color: '#536966',
  },

  loginLink: {
    fontSize: 13,
    fontWeight: '800',
    color: '#087E83',
  },
});
