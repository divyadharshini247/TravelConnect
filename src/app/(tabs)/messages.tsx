
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';

type Conversation = {
  conversation_id: string;
  other_user_id: string;
  username: string | null;
  display_name: string | null;
  avatar: string | null;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
};

function formatConversationTime(timestamp: string | null) {
  if (!timestamp) return '';

  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';

  return date.toLocaleDateString([], { weekday: 'long' });
}

export default function MessagesScreen() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [newChatNotice, setNewChatNotice] = useState('');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const loadCountRef = useRef(0);
  const refreshInFlightRef = useRef(false);

  const { colors, mode } = useTheme();
  console.log('MESSAGES THEME:', mode);

  const loadConversations = useCallback(async () => {
    loadCountRef.current += 1;
    const requestId = ++requestIdRef.current;
    const isCurrentRequest = () => requestIdRef.current === requestId;

    setLoading(true);
    setLoadError(null);

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (!isCurrentRequest()) return;

      if (sessionError) {
        setConversations([]);
        setLoadError('Could not verify your session. Please try again.');
        return;
      }

      if (!session) {
        setConversations([]);
        setLoadError('Sign in to view your conversations.');
        return;
      }

      const { data, error } = await supabase.rpc('list_my_conversations');

      if (!isCurrentRequest()) return;

      if (error) {
        setConversations([]);
        setLoadError('Could not load conversations. Please try again.');
        return;
      }

      setConversations(data ?? []);
    } catch {
      if (!isCurrentRequest()) return;
      setConversations([]);
      setLoadError(
        'Unable to load conversations. Check your connection and try again.'
      );
    } finally {
      if (isCurrentRequest()) setLoading(false);
      loadCountRef.current -= 1;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadConversations();
      const channel = supabase
        .channel('messages-preview-updates')
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'messages',
          },
          () => void loadConversations()
        )
        .subscribe((status, error) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setNewChatNotice(
              error?.message ||
                'Live conversation updates are unavailable. Pull to refresh.'
            );
          }
        });

      return () => {
        requestIdRef.current += 1;
        void supabase.removeChannel(channel);
      };
    }, [loadConversations])
  );

  const refreshConversations = useCallback(async () => {
    if (refreshInFlightRef.current || loadCountRef.current > 0) return;
    refreshInFlightRef.current = true;
    setRefreshing(true);

    try {
      await loadConversations();
    } finally {
      refreshInFlightRef.current = false;
      setRefreshing(false);
    }
  }, [loadConversations]);

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
      paddingHorizontal: 20,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 12,
      marginBottom: 23,
    },
    eyebrow: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 2,
      color: colors.teal,
      marginBottom: 5,
    },
    title: {
      fontSize: 27,
      fontWeight: '800',
      color: colors.deepOcean,
    },
    subtitle: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 4,
    },
    inlineNotice: {
      color: colors.teal,
      fontSize: 12,
      lineHeight: 18,
      marginBottom: 12,
    },
    newButton: {
      backgroundColor: colors.teal,
      width: 46,
      height: 46,
      borderRadius: 15,
      justifyContent: 'center',
      alignItems: 'center',
    },
    searchContainer: {
      height: 49,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 15,
      backgroundColor: colors.card,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      marginBottom: 25,
      gap: 10,
    },
    searchInput: {
      flex: 1,
      fontSize: 13,
      color: colors.text,
    },
    scrollContent: {
      paddingBottom: 30,
    },
    sectionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    sectionTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.deepOcean,
    },
    chatCount: {
      fontSize: 10,
      color: colors.muted,
    },
    chatItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 15,
      paddingHorizontal: 10,
      backgroundColor: colors.card,
      borderRadius: 16,
      marginBottom: 9,
      borderWidth: 1,
      borderColor: colors.border,
    },
    chatPressed: {
      opacity: 0.75,
    },
    avatarContainer: {
      position: 'relative',
    },
    avatar: {
      width: 53,
      height: 53,
      borderRadius: 27,
      backgroundColor: colors.seaMist,
      justifyContent: 'center',
      alignItems: 'center',
    },
    avatarText: {
      fontSize: 26,
    },
    activeDot: {
      position: 'absolute',
      right: 0,
      bottom: 1,
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: colors.coral,
      borderWidth: 2,
      borderColor: colors.card,
    },
    chatDetails: {
      flex: 1,
      marginLeft: 12,
    },
    chatTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
    },
    participantInfo: {
      flex: 1,
      marginRight: 8,
    },
    name: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.deepOcean,
    },
    username: {
      fontSize: 10,
      color: colors.muted,
      marginTop: 2,
    },
    time: {
      fontSize: 10,
      color: colors.muted,
    },
    chatBottom: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 6,
    },
    message: {
      flex: 1,
      fontSize: 12,
      color: colors.secondaryText,
      marginRight: 8,
    },
    unreadMessage: {
      color: colors.text,
      fontWeight: '700',
    },
    unreadBadge: {
      backgroundColor: colors.teal,
      minWidth: 21,
      height: 21,
      borderRadius: 11,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 5,
    },
    unreadText: {
      color: colors.white,
      fontSize: 10,
      fontWeight: '800',
    },
    emptyContainer: {
      alignItems: 'center',
      marginTop: 55,
    },
    emptyIcon: {
      width: 65,
      height: 65,
      borderRadius: 23,
      backgroundColor: colors.seaMist,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 15,
    },
    emptyTitle: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.deepOcean,
    },
    emptyText: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 6,
      textAlign: 'center',
    },
    loadingContainer: {
      alignItems: 'center',
      marginTop: 55,
      gap: 10,
    },
    retryButton: {
      paddingHorizontal: 16,
      paddingVertical: 9,
      borderRadius: 12,
      backgroundColor: colors.teal,
      marginTop: 14,
    },
    retryText: {
      color: colors.white,
      fontSize: 12,
      fontWeight: '700',
    },
    footer: {
      alignItems: 'center',
      marginTop: 35,
    },
    footerBrand: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.teal,
    },
    footerTagline: {
      fontSize: 10,
      color: colors.muted,
      marginTop: 5,
    },
  });

  const normalizedSearch = search.trim().toLowerCase();
  const filteredChats = conversations.filter((chat) => {
    const displayName = chat.display_name || '';
    const username = chat.username || '';
    return (
      displayName.toLowerCase().includes(normalizedSearch) ||
      username.toLowerCase().includes(normalizedSearch)
    );
  });

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={
          mode === 'dark' ? 'light-content' : 'dark-content'
        }
      />

      <View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 190,
        }}
        pointerEvents="none"
      >
        <Svg
          width="100%"
          height="190"
          viewBox="0 0 400 190"
          preserveAspectRatio="none"
        >
          <Path
            d="M0 0 H400 V65 C330 115 270 35 200 75 C125 120 65 45 0 95 Z"
            fill={colors.seaMist}
          />
          <Path
            d="M0 0 H400 V45 C325 90 270 25 195 60 C115 100 65 40 0 75 Z"
            fill={colors.teal}
            opacity={0.22}
          />
          <Path
            d="M0 0 H400 V30 C325 72 270 15 200 45 C125 80 60 25 0 55 Z"
            fill={colors.coral}
            opacity={0.20}
          />
          <Path
            d="M0 0 H400 V18 C325 48 265 10 195 30 C120 55 65 15 0 35 Z"
            fill={colors.gold}
            opacity={0.35}
          />
        </Svg>
      </View>

      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>STAY CONNECTED</Text>
          <Text style={styles.title}>Messages</Text>
          <Text style={styles.subtitle}>
            Your travel conversations
          </Text>
        </View>

        <Pressable
          style={styles.newButton}
          onPress={() =>
            setNewChatNotice('New chats will be available in a future update.')
          }
        >
          <Ionicons
            name="create-outline"
            size={23}
            color={colors.white}
          />
        </Pressable>
      </View>

      {newChatNotice ? (
        <Text style={styles.inlineNotice}>{newChatNotice}</Text>
      ) : null}

      <View style={styles.searchContainer}>
        <Ionicons
          name="search-outline"
          size={20}
          color={colors.teal}
        />

        <TextInput
          style={styles.searchInput}
          placeholder="Search conversations"
          placeholderTextColor={colors.muted}
          value={search}
          onChangeText={setSearch}
        />

        {search.length > 0 && (
          <Pressable onPress={() => setSearch('')}>
            <Ionicons
              name="close-circle"
              size={19}
              color={colors.muted}
            />
          </Pressable>
        )}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refreshConversations()}
            tintColor={colors.teal}
            colors={[colors.teal]}
            progressBackgroundColor={colors.card}
          />
        }
      >
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>All Messages</Text>
          <Text style={styles.chatCount}>
            {loading
              ? 'Loading...'
              : loadError
                ? 'Unavailable'
                : `${filteredChats.length} conversations`}
          </Text>
        </View>

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator color={colors.teal} size="small" />
            <Text style={styles.emptyText}>Loading conversations...</Text>
          </View>
        ) : loadError ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIcon}>
              <Ionicons
                name="alert-circle-outline"
                size={31}
                color={colors.teal}
              />
            </View>
            <Text style={styles.emptyTitle}>Could not load messages</Text>
            <Text style={styles.emptyText}>{loadError}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void loadConversations()}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : filteredChats.map((chat) => {
          const displayName =
            chat.display_name?.trim() || chat.username?.trim() || 'Traveler';
          const unreadCount = Math.max(0, chat.unread_count || 0);

          return (
            <Pressable
              key={chat.conversation_id}
              style={({ pressed }) => [
                styles.chatItem,
                pressed && styles.chatPressed,
              ]}
              onPress={() =>
                router.push({
                  pathname: '/chat',
                  params: {
                    conversation_id: chat.conversation_id,
                    other_user_id: chat.other_user_id,
                    name: displayName,
                    avatar: chat.avatar || '',
                  },
                })
              }
            >
              <View style={styles.avatarContainer}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {chat.avatar || '🧑🏻‍🚀'}
                  </Text>
                </View>

                {unreadCount > 0 && (
                  <View style={styles.activeDot} />
                )}
              </View>

              <View style={styles.chatDetails}>
                <View style={styles.chatTop}>
                  <View style={styles.participantInfo}>
                    <Text style={styles.name} numberOfLines={1}>
                      {displayName}
                    </Text>
                    {chat.username ? (
                      <Text style={styles.username} numberOfLines={1}>
                        @{chat.username}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.time}>
                    {formatConversationTime(chat.last_message_at)}
                  </Text>
                </View>

                <View style={styles.chatBottom}>
                  <Text
                    style={[
                      styles.message,
                      unreadCount > 0 && styles.unreadMessage,
                    ]}
                    numberOfLines={1}
                  >
                    {chat.last_message || 'No messages yet'}
                  </Text>

                  {unreadCount > 0 && (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadText}>
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </Pressable>
          );
        })}

        {!loading && !loadError && filteredChats.length === 0 && (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIcon}>
              <Ionicons
                name="chatbubbles-outline"
                size={31}
                color={colors.teal}
              />
            </View>

            <Text style={styles.emptyTitle}>
              {conversations.length === 0
                ? 'No conversations yet'
                : 'No conversations found'}
            </Text>
            <Text style={styles.emptyText}>
              {conversations.length === 0
                ? 'Your travel conversations will appear here.'
                : 'Try searching by display name or username.'}
            </Text>
          </View>
        )}

        <View style={styles.footer}>
          <Text style={styles.footerBrand}>TravelConnect</Text>
          <Text style={styles.footerTagline}>
            Different Paths. One Connection.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
