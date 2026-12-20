import { Ionicons } from '@expo/vector-icons';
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

import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';

const AVATARS = [
  '🧑🏻‍🚀',
  '🧑🏻‍🎨',
  '🧑🏻‍💻',
  '🧑🏻‍🍳',
  '🧑🏻‍🎤',
  '🧑🏻‍⚕️',
  '🧑🏻‍🏫',
  '🧑🏻‍🎓',
  '🌻',
  '😈',
  '🦋',
  '🌙',
];

const INTERESTS = [
  'Adventure',
  'Road Trips',
  'Photography',
  'Food',
  'Nature',
  'Culture',
  'Camping',
  'Beaches',
  'Mountains',
  'Music',
];

const PROFILE_FIELDS =
  'username, display_name, bio, location, avatar, interests';

export default function EditProfileScreen() {
  const router = useRouter();
  const { colors, mode } = useTheme();
  const styles = createStyles(colors);
  const saveInFlight = useRef(false);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [interests, setInterests] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [profileReady, setProfileReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [displayNameError, setDisplayNameError] = useState('');

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) throw userError;
        if (!user) {
          throw new Error('Please sign in again to edit your profile.');
        }

        const { data, error } = await supabase
          .from('profiles')
          .select(PROFILE_FIELDS)
          .eq('id', user.id)
          .maybeSingle();

        if (error) throw error;
        if (!data) {
          throw new Error(
            'No saved profile was found. Return to Profile and complete your profile first.'
          );
        }

        if (!active) return;
        setUsername(data.username ?? '');
        setDisplayName(data.display_name ?? '');
        setBio(data.bio ?? '');
        setLocation(data.location ?? '');
        setAvatar(data.avatar || AVATARS[0]);
        setInterests(data.interests ?? []);
        setProfileReady(true);
      } catch (error) {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : 'Could not load your profile. Please try again.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadProfile();
    return () => {
      active = false;
    };
  }, []);

  const toggleInterest = (interest: string) => {
    setInterests((current) =>
      current.includes(interest)
        ? current.filter((item) => item !== interest)
        : [...current, interest]
    );
  };

  const handleSave = async () => {
    if (saveInFlight.current || saving) return;

    const normalizedUsername = username.trim().toLowerCase();
    const normalizedDisplayName = displayName.trim();
    const nextUsernameError = /^[a-z0-9_.]{1,20}$/.test(normalizedUsername)
      ? ''
      : 'Use 1–20 letters, numbers, underscores, or periods.';
    const nextDisplayNameError = normalizedDisplayName
      ? ''
      : 'Please enter your display name.';

    setUsernameError(nextUsernameError);
    setDisplayNameError(nextDisplayNameError);
    setFormError('');

    if (nextUsernameError || nextDisplayNameError) return;

    saveInFlight.current = true;
    setSaving(true);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) throw new Error('Please sign in again before saving.');

      const { data, error } = await supabase
        .from('profiles')
        .update({
          username: normalizedUsername,
          display_name: normalizedDisplayName,
          bio: bio.trim(),
          location: location.trim(),
          avatar,
          interests,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)
        .select('id')
        .maybeSingle();

      if (error) {
        if (error.code === '23505') {
          setUsernameError('That username is already in use.');
          return;
        }
        throw error;
      }
      if (!data) {
        throw new Error(
          'Your profile could not be updated. Please reload and try again.'
        );
      }

      router.back();
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Could not save your profile. Please try again.'
      );
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} />
      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={10}
              onPress={() => router.back()}
              style={styles.backButton}
            >
              <Ionicons name="chevron-back" size={22} color={colors.deepOcean} />
            </Pressable>
            <View style={styles.headerText}>
              <Text style={styles.eyebrow}>YOUR TRAVEL STORY</Text>
              <Text style={styles.title}>Edit Profile</Text>
            </View>
          </View>

          {loading ? (
            <View style={styles.statusCard}>
              <ActivityIndicator size="small" color={colors.teal} />
              <Text style={styles.statusText}>Loading your profile...</Text>
            </View>
          ) : !profileReady ? (
            <View style={styles.statusCard}>
              <Text accessibilityRole="alert" style={styles.formError}>
                {loadError || 'Your profile could not be loaded.'}
              </Text>
              <Pressable style={styles.secondaryButton} onPress={() => router.back()}>
                <Text style={styles.secondaryButtonText}>Back to Profile</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Profile details</Text>

                <Text style={styles.label}>Username</Text>
                <TextInput
                  accessibilityLabel="Username"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={20}
                  onChangeText={(value) => {
                    setUsername(value.replace(/[^a-zA-Z0-9_.]/g, ''));
                    setUsernameError('');
                  }}
                  placeholder="yourusername"
                  placeholderTextColor={colors.muted}
                  style={[styles.input, usernameError ? styles.inputError : null]}
                  value={username}
                />
                {usernameError ? (
                  <Text accessibilityRole="alert" style={styles.fieldError}>
                    {usernameError}
                  </Text>
                ) : null}

                <Text style={styles.label}>Display name</Text>
                <TextInput
                  accessibilityLabel="Display name"
                  maxLength={35}
                  onChangeText={(value) => {
                    setDisplayName(value);
                    setDisplayNameError('');
                  }}
                  placeholder="Your name"
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.input,
                    displayNameError ? styles.inputError : null,
                  ]}
                  value={displayName}
                />
                {displayNameError ? (
                  <Text accessibilityRole="alert" style={styles.fieldError}>
                    {displayNameError}
                  </Text>
                ) : null}

                <Text style={styles.label}>Bio</Text>
                <TextInput
                  accessibilityLabel="Bio"
                  maxLength={150}
                  multiline
                  onChangeText={setBio}
                  placeholder="Tell other travellers a little about you"
                  placeholderTextColor={colors.muted}
                  style={[styles.input, styles.multilineInput]}
                  textAlignVertical="top"
                  value={bio}
                />
                <Text style={styles.counter}>{bio.length}/150</Text>

                <Text style={styles.label}>Location</Text>
                <TextInput
                  accessibilityLabel="Location"
                  maxLength={40}
                  onChangeText={setLocation}
                  placeholder="City or region"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  value={location}
                />
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Choose your avatar</Text>
                <View style={styles.avatarGrid}>
                  {AVATARS.map((option) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Choose avatar ${option}`}
                      accessibilityState={{ selected: avatar === option }}
                      key={option}
                      onPress={() => setAvatar(option)}
                      style={[
                        styles.avatarOption,
                        avatar === option ? styles.avatarOptionSelected : null,
                      ]}
                    >
                      <Text style={styles.avatarEmoji}>{option}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Travel interests</Text>
                <Text style={styles.sectionHint}>
                  Choose the things you enjoy exploring.
                </Text>
                <View style={styles.interestsGrid}>
                  {INTERESTS.map((interest) => {
                    const selected = interests.includes(interest);
                    return (
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        key={interest}
                        onPress={() => toggleInterest(interest)}
                        style={[
                          styles.interestOption,
                          selected ? styles.interestOptionSelected : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.interestText,
                            selected ? styles.interestTextSelected : null,
                          ]}
                        >
                          {interest}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {formError ? (
                <Text accessibilityRole="alert" style={styles.formError}>
                  {formError}
                </Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => void handleSave()}
                style={[styles.saveButton, saving ? styles.disabledButton : null]}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : null}
                <Text style={styles.saveButtonText}>
                  {saving ? 'Saving...' : 'Save Changes'}
                </Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    keyboardAvoiding: {
      flex: 1,
    },
    content: {
      paddingHorizontal: 20,
      paddingTop: 10,
      paddingBottom: 36,
      gap: 16,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 4,
      gap: 12,
    },
    backButton: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerText: {
      flex: 1,
    },
    eyebrow: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1.6,
      color: colors.teal,
      marginBottom: 3,
    },
    title: {
      fontSize: 25,
      fontWeight: '800',
      color: colors.deepOcean,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: 20,
      padding: 18,
      borderWidth: 1,
      borderColor: colors.border,
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.deepOcean,
      marginBottom: 15,
    },
    sectionHint: {
      color: colors.secondaryText,
      fontSize: 12,
      lineHeight: 18,
      marginTop: -8,
      marginBottom: 13,
    },
    label: {
      color: colors.text,
      fontSize: 12,
      fontWeight: '700',
      marginBottom: 7,
      marginTop: 13,
    },
    input: {
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      paddingHorizontal: 13,
      color: colors.text,
      fontSize: 14,
    },
    inputError: {
      borderColor: colors.coral,
    },
    multilineInput: {
      minHeight: 96,
      paddingTop: 12,
    },
    fieldError: {
      color: colors.coral,
      fontSize: 11,
      lineHeight: 16,
      marginTop: 5,
    },
    counter: {
      color: colors.muted,
      fontSize: 10,
      textAlign: 'right',
      marginTop: 5,
    },
    avatarGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    avatarOption: {
      width: 48,
      height: 48,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarOptionSelected: {
      borderColor: colors.teal,
      backgroundColor: colors.seaMist,
      borderWidth: 2,
    },
    avatarEmoji: {
      fontSize: 25,
    },
    interestsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 9,
    },
    interestOption: {
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    interestOptionSelected: {
      borderColor: colors.teal,
      backgroundColor: colors.seaMist,
    },
    interestText: {
      color: colors.secondaryText,
      fontSize: 12,
      fontWeight: '600',
    },
    interestTextSelected: {
      color: colors.deepOcean,
    },
    formError: {
      color: colors.coral,
      fontSize: 12,
      lineHeight: 18,
      marginBottom: 8,
    },
    statusCard: {
      backgroundColor: colors.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 20,
      alignItems: 'center',
      gap: 12,
    },
    statusText: {
      color: colors.secondaryText,
      fontSize: 13,
    },
    secondaryButton: {
      minHeight: 44,
      borderRadius: 12,
      backgroundColor: colors.seaMist,
      paddingHorizontal: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryButtonText: {
      color: colors.deepOcean,
      fontSize: 13,
      fontWeight: '700',
    },
    saveButton: {
      minHeight: 52,
      borderRadius: 14,
      backgroundColor: colors.teal,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
    },
    disabledButton: {
      opacity: 0.7,
    },
    saveButtonText: {
      color: colors.white,
      fontSize: 14,
      fontWeight: '800',
    },
  });
}
