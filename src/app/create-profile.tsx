
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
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

const COLORS = {
  background: '#F7F5EF',
  navy: '#087E83',
  teal: '#087E83',
  white: '#FFFFFF',
  muted: '#536966',
  border: '#D9E1DC',
  seaMist: '#D8E9E4',
  coral: '#E66B42',
  gold: '#E7B957',
};

const AVATARS = [
  '🧑🏻‍🚀', '🧑🏻‍🎨', '🧑🏻‍💻', '🧑🏻‍🍳',
  '🧑🏻‍🎤', '🧑🏻‍⚕️', '🧑🏻‍🏫', '🧑🏻‍🎓',
  '🌻', '😈', '🦋', '🌙',
];

const INTERESTS = [
  'Adventure', 'Road Trips', 'Photography', 'Food',
  'Nature', 'Culture', 'Camping', 'Beaches',
  'Mountains', 'Music',
];

export default function CreateProfileScreen() {
  const router = useRouter();
  const profileSaveInFlight = useRef(false);

  const displayNameRef = useRef<any>(null);
  const usernameRef = useRef<any>(null);
  const bioRef = useRef<any>(null);
  const locationRef = useRef<any>(null);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState('🧑🏻‍🚀');
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [showNameError, setShowNameError] = useState(false);
  const [showUsernameError, setShowUsernameError] = useState(false);
  const [usernameErrorMessage, setUsernameErrorMessage] = useState(
    'Please enter your username.'
  );
  const [formFeedback, setFormFeedback] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;

    const loadSignupDetails = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (!active) return;

        if (error) {
          setFormFeedback(error.message);
          return;
        }

        const metadata = data.session?.user.user_metadata;

        if (typeof metadata?.display_name === 'string') {
          setDisplayName(metadata.display_name);
        }

        if (typeof metadata?.username === 'string') {
          setUsername(metadata.username);
        }
      } catch (error) {
        if (active) {
          setFormFeedback(
            error instanceof Error
              ? error.message
              : 'Please try again or enter your profile details manually.'
          );
        }
      }
    };

    void loadSignupDetails();

    return () => {
      active = false;
    };
  }, []);

  const toggleInterest = (interest: string) => {
    setSelectedInterests((current) =>
      current.includes(interest)
        ? current.filter((item) => item !== interest)
        : [...current, interest]
    );
  };

  const handleComplete = async () => {
    const nameIsEmpty = !displayName.trim();
    const usernameIsEmpty = !username.trim();

    setShowNameError(nameIsEmpty);
    setShowUsernameError(usernameIsEmpty);
    setUsernameErrorMessage('Please enter your username.');
    setFormFeedback('');

    if (nameIsEmpty || usernameIsEmpty) {
      if (nameIsEmpty) {
        displayNameRef.current?.focus();
      } else {
        usernameRef.current?.focus();
      }
      return;
    }

    if (loading || profileSaveInFlight.current) return;

    Keyboard.dismiss();
    profileSaveInFlight.current = true;
    setLoading(true);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        router.replace({
          pathname: '/login',
          params: {
            notice:
              'Your session expired. Please log in to complete your profile.',
          },
        });
        return;
      }

      const { error } = await supabase.from('profiles').upsert(
        {
          id: user.id,
          username: username.trim().toLowerCase(),
          display_name: displayName.trim(),
          bio: bio.trim(),
          location: location.trim(),
          avatar: selectedAvatar,
          interests: selectedInterests,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );

      if (error) {
        if (error.code === '23505') {
          setShowUsernameError(true);
          setUsernameErrorMessage(
            'This username is already taken. Please choose another one.'
          );
        } else {
          setFormFeedback(error.message);
        }
        return;
      }

      router.replace('/(tabs)');
    } catch (error) {
      setFormFeedback(
        error instanceof Error
          ? error.message
          : 'Could not save your profile. Please try again.'
      );
    } finally {
      profileSaveInFlight.current = false;
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.scrollContent}
        >
          <View style={styles.header}>
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                router.back();
              }}
              style={styles.backButton}
              hitSlop={10}
            >
              <Text style={styles.backArrow}>‹</Text>
            </Pressable>

            <Text style={styles.brand}>TRAVELCONNECT</Text>

            <View style={styles.headerRight}>
              <Text style={styles.stepText}>03 / 03</Text>
            </View>
          </View>

          <View style={styles.intro}>
            <Text style={styles.eyebrow}>YOUR JOURNEY STARTS HERE</Text>
            <Text style={styles.heading}>
              Make it
              {'\n'}
              <Text style={styles.headingAccent}>personal.</Text>
            </Text>
            <Text style={styles.subtitle}>
              Every great journey begins with an introduction. Create a
              profile that feels like you.
            </Text>
          </View>

          <View style={styles.avatarCard}>
            <View style={styles.avatarTopRow}>
              <View>
                <Text style={styles.sectionEyebrow}>YOUR TRAVEL IDENTITY</Text>
                <Text style={styles.avatarTitle}>Choose your vibe</Text>
              </View>
              <Text style={styles.sparkle}>✦</Text>
            </View>

            <View style={styles.avatarPreviewArea}>
              <View style={styles.avatarOuterRing}>
                <View style={styles.avatarInner}>
                  <Text style={styles.avatarEmoji}>{selectedAvatar}</Text>
                </View>
              </View>
              <Text style={styles.avatarHint}>Your avatar, your story.</Text>
            </View>

            <Text style={styles.chooseLabel}>PICK AN AVATAR</Text>

            <View style={styles.avatarGrid}>
              {AVATARS.map((avatar) => {
                const isSelected = selectedAvatar === avatar;

                return (
                  <Pressable
                    key={avatar}
                    onPress={() => setSelectedAvatar(avatar)}
                    style={[
                      styles.avatarOption,
                      isSelected && styles.avatarOptionSelected,
                    ]}
                  >
                    <Text style={styles.avatarOptionEmoji}>{avatar}</Text>
                    {isSelected && (
                      <View style={styles.selectedCheck}>
                        <Text style={styles.checkText}>✓</Text>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionEyebrow}>
              THE PERSON BEHIND THE JOURNEY
            </Text>
            <Text style={styles.sectionTitle}>A little about you</Text>
          </View>

          <View style={styles.formCard}>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>DISPLAY NAME</Text>
              <TextInput
                ref={displayNameRef}
                style={styles.input}
                placeholder="What should we call you?"
                placeholderTextColor={COLORS.muted}
                value={displayName}
                onChangeText={(value) => {
                  setDisplayName(value);
                  setShowNameError(false);
                  setFormFeedback('');
                }}
                maxLength={35}
                autoCapitalize="words"
                returnKeyType="next"
                onSubmitEditing={() => usernameRef.current?.focus()}
              />
              {showNameError && (
                <Text style={styles.errorText}>
                  Please enter your display name.
                </Text>
              )}
            </View>

            <View style={styles.fieldDivider} />

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>USERNAME</Text>
              <View style={styles.usernameContainer}>
                <Text style={styles.usernameAt}>@</Text>
                <TextInput
                  ref={usernameRef}
                  style={styles.usernameInput}
                  placeholder="yourusername"
                  placeholderTextColor={COLORS.muted}
                  value={username}
                  onChangeText={(value) => {
                    setUsername(
                      value.toLowerCase().replace(/[^a-z0-9_.]/g, '')
                    );
                    setShowUsernameError(false);
                    setUsernameErrorMessage('Please enter your username.');
                    setFormFeedback('');
                  }}
                  maxLength={20}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="next"
                  onSubmitEditing={() => bioRef.current?.focus()}
                />
              </View>
              <Text style={styles.helperText}>
                Your unique identity on TravelConnect.
              </Text>
              {showUsernameError && (
                <Text style={styles.errorText}>
                  {usernameErrorMessage}
                </Text>
              )}
            </View>

            <View style={styles.fieldDivider} />

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>YOUR BIO</Text>
              <TextInput
                ref={bioRef}
                style={styles.bioInput}
                placeholder="A traveller, a dreamer, a story collector..."
                placeholderTextColor={COLORS.muted}
                value={bio}
                onChangeText={setBio}
                multiline
                maxLength={150}
                textAlignVertical="top"
                returnKeyType="next"
                blurOnSubmit
                onSubmitEditing={() => locationRef.current?.focus()}
              />
              <Text style={styles.characterCount}>{bio.length}/150</Text>
            </View>

            <View style={styles.fieldDivider} />

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>BASED IN (OPTIONAL)</Text>
              <TextInput
                ref={locationRef}
                style={styles.input}
                placeholder="Your city"
                placeholderTextColor={COLORS.muted}
                value={location}
                onChangeText={setLocation}
                maxLength={40}
                returnKeyType="done"
                onSubmitEditing={() => Keyboard.dismiss()}
              />
            </View>
          </View>

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionEyebrow}>WHAT MOVES YOU?</Text>
            <Text style={styles.sectionTitle}>Your kind of journey</Text>
            <Text style={styles.sectionDescription}>
              Choose the things you love. You can select more than one.
            </Text>
          </View>

          <View style={styles.interestContainer}>
            {INTERESTS.map((interest) => {
              const isSelected = selectedInterests.includes(interest);

              return (
                <Pressable
                  key={interest}
                  onPress={() => toggleInterest(interest)}
                  style={[
                    styles.interestChip,
                    isSelected && styles.interestChipSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.interestText,
                      isSelected && styles.interestTextSelected,
                    ]}
                  >
                    {isSelected ? '✓  ' : '+  '}
                    {interest}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.privacyCard}>
            <View style={styles.privacyIcon}>
              <Text style={styles.privacyIconText}>✧</Text>
            </View>
            <View style={styles.privacyContent}>
              <Text style={styles.privacyTitle}>Your privacy matters</Text>
              <Text style={styles.privacyDescription}>
                Your location discovery stays off until you choose to turn it
                on. You're always in control.
              </Text>
            </View>
          </View>

          {formFeedback ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {formFeedback}
            </Text>
          ) : null}

          <Pressable
            style={({ pressed }) => [
              styles.completeButton,
              pressed && styles.buttonPressed,
              loading && { opacity: 0.6 },
            ]}
            onPress={handleComplete}
            disabled={loading}
          >
            <Text style={styles.completeButtonText}>
              {loading ? 'Saving Profile...' : 'Complete my profile'}
            </Text>
            {!loading && <Text style={styles.completeArrow}>→</Text>}
          </Pressable>

          <Text style={styles.footerText}>
            YOUR NEXT ADVENTURE IS WAITING ✦
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingBottom: 38,
  },
  header: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    width: 38,
    height: 38,
    justifyContent: 'center',
  },
  backArrow: {
    color: COLORS.navy,
    fontSize: 38,
    lineHeight: 40,
    fontWeight: '300',
  },
  brand: {
    color: COLORS.navy,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 3,
  },
  headerRight: {
    width: 38,
    alignItems: 'flex-end',
  },
  stepText: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  intro: {
    paddingTop: 27,
    paddingBottom: 25,
  },
  eyebrow: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2.2,
    marginBottom: 12,
  },
  heading: {
    color: COLORS.navy,
    fontSize: 43,
    lineHeight: 47,
    fontWeight: '800',
    letterSpacing: -1.8,
  },
  headingAccent: {
    fontWeight: '300',
    fontStyle: 'italic',
  },
  subtitle: {
    color: COLORS.muted,
    fontSize: 13,
    lineHeight: 21,
    marginTop: 13,
    maxWidth: 310,
  },
  avatarCard: {
    backgroundColor: COLORS.white,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 20,
    marginBottom: 31,
  },
  avatarTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  sectionEyebrow: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.7,
  },
  avatarTitle: {
    color: COLORS.navy,
    fontSize: 19,
    fontWeight: '700',
    marginTop: 6,
  },
  sparkle: {
    color: COLORS.navy,
    fontSize: 25,
  },
  avatarPreviewArea: {
    alignItems: 'center',
    paddingVertical: 23,
  },
  avatarOuterRing: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  avatarInner: {
    width: 94,
    height: 94,
    borderRadius: 47,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarEmoji: {
    fontSize: 53,
  },
  avatarHint: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 11,
  },
  chooseLabel: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 13,
  },
  avatarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  avatarOption: {
    width: '22%',
    aspectRatio: 1,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarOptionSelected: {
    borderColor: COLORS.navy,
    borderWidth: 2,
    backgroundColor: '#F5F1F1',
  },
  avatarOptionEmoji: {
    fontSize: 27,
  },
  selectedCheck: {
    position: 'absolute',
    top: -5,
    right: -5,
    width: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: COLORS.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: '800',
  },
  sectionHeader: {
    marginBottom: 15,
  },
  sectionTitle: {
    color: COLORS.navy,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginTop: 6,
  },
  sectionDescription: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 6,
  },
  formCard: {
    backgroundColor: COLORS.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 17,
    marginBottom: 31,
  },
  fieldGroup: {
    paddingVertical: 17,
  },
  fieldLabel: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 10,
  },
  input: {
    color: COLORS.navy,
    fontSize: 14,
    paddingVertical: 5,
    paddingHorizontal: 0,
  },
  fieldDivider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  usernameContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  usernameAt: {
    color: COLORS.navy,
    fontSize: 16,
    fontWeight: '700',
    marginRight: 5,
  },
  usernameInput: {
    flex: 1,
    color: COLORS.navy,
    fontSize: 14,
    paddingVertical: 5,
  },
  helperText: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 7,
  },
  bioInput: {
    minHeight: 75,
    color: COLORS.navy,
    fontSize: 13,
    lineHeight: 20,
    padding: 0,
  },
  characterCount: {
    color: COLORS.muted,
    fontSize: 10,
    textAlign: 'right',
    marginTop: 5,
  },
  errorText: {
    color: '#C44738',
    fontSize: 11,
    marginTop: 7,
  },
  interestContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
    marginBottom: 27,
  },
  interestChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    borderRadius: 30,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  interestChipSelected: {
    backgroundColor: COLORS.navy,
    borderColor: COLORS.navy,
  },
  interestText: {
    color: COLORS.navy,
    fontSize: 11,
    fontWeight: '600',
  },
  interestTextSelected: {
    color: COLORS.white,
  },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    padding: 16,
    marginBottom: 25,
  },
  privacyIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  privacyIconText: {
    color: COLORS.navy,
    fontSize: 21,
  },
  privacyContent: {
    flex: 1,
  },
  privacyTitle: {
    color: COLORS.navy,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 5,
  },
  privacyDescription: {
    color: COLORS.muted,
    fontSize: 11,
    lineHeight: 17,
  },
  completeButton: {
    height: 58,
    borderRadius: 17,
    backgroundColor: COLORS.navy,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  completeButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  completeArrow: {
    color: COLORS.white,
    fontSize: 21,
    marginLeft: 12,
  },
  buttonPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  footerText: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2,
    textAlign: 'center',
    marginTop: 22,
  },
});
