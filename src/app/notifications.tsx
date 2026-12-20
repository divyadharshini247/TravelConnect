import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';

type NotificationType =
  | 'connection_request'
  | 'connection_accepted'
  | 'new_message';

type NotificationRow = {
  id: string;
  user_id: string;
  notification_type: NotificationType;
  actor_id: string | null;
  reference_id: string;
  created_at: string;
  read_at: string | null;
};

type NotificationActor = {
  display_name: string | null;
  username: string | null;
};

type ConnectionRequestActor = NotificationActor & {
  request_id: string;
  direction: 'incoming' | 'outgoing';
  other_user_id: string;
};

type NotificationItem = NotificationRow & {
  actor: NotificationActor | null;
};

async function getAuthenticatedUserId() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) throw error;
  if (!user) throw new Error('Sign in to view your notifications.');

  return user.id;
}

function formatNotificationTime(timestamp: string) {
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

  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });
}

function getNotificationTitle(type: NotificationType) {
  switch (type) {
    case 'connection_request':
      return 'Connection request';
    case 'connection_accepted':
      return 'Connection accepted';
    case 'new_message':
      return 'New message';
  }
}

function getNotificationMessage(
  type: NotificationType,
  actor: NotificationActor | null
) {
  const name = actor?.display_name?.trim() || actor?.username?.trim();

  switch (type) {
    case 'connection_request':
      return name
        ? `${name} sent you a connection request.`
        : 'You have a new connection request.';
    case 'connection_accepted':
      return name
        ? `${name} accepted your connection request.`
        : 'Your connection request was accepted.';
    case 'new_message':
      return name ? `${name} sent you a message.` : 'You have a new message.';
  }
}

function getNotificationIcon(type: NotificationType) {
  switch (type) {
    case 'connection_request':
      return 'person-add-outline';
    case 'connection_accepted':
      return 'checkmark-circle-outline';
    case 'new_message':
      return 'chatbubble-ellipses-outline';
  }
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { colors, mode } = useTheme();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const actionInFlightRef = useRef(false);

  const styles = createStyles(colors);

  const loadNotifications = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setLoadError('');

    try {
      const userId = await getAuthenticatedUserId();
      const { data, error } = await supabase
        .from('notifications')
        .select(
          'id, user_id, notification_type, actor_id, reference_id, created_at, read_at'
        )
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(100);

      if (error) throw error;
      if (!Array.isArray(data)) {
        throw new Error('The notifications service returned an unexpected response.');
      }

      const rows = data as NotificationRow[];
      let requestActors: ConnectionRequestActor[] = [];

      if (rows.some((row) => row.notification_type === 'connection_request')) {
        const { data: requests, error: requestsError } = await supabase.rpc(
          'list_my_connection_requests',
          {
            p_limit: 50,
            p_offset: 0,
          }
        );

        if (requestsError) throw requestsError;
        if (!Array.isArray(requests)) {
          throw new Error('Could not safely resolve request notification actors.');
        }
        requestActors = requests;
      }

      if (requestId !== requestIdRef.current) return;

      const requestsById = new Map<string, ConnectionRequestActor>(
        requestActors.map((request) => [request.request_id, request])
      );

      setNotifications(
        rows.map((notification) => {
          if (notification.notification_type === 'connection_request') {
            const request = requestsById.get(notification.reference_id);
            return {
              ...notification,
              actor:
                request?.direction === 'incoming' &&
                request.other_user_id === notification.actor_id
                  ? request
                  : null,
            };
          }

          return { ...notification, actor: null };
        })
      );
    } catch (error) {
      if (requestId === requestIdRef.current) {
        setLoadError(
          error instanceof Error
            ? error.message
            : 'Could not load notifications. Please try again.'
        );
      }
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadNotifications();
      return () => {
        requestIdRef.current += 1;
      };
    }, [loadNotifications])
  );

  const markAsRead = async (notificationId: string) => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setProcessingId(`read:${notificationId}`);
    setActionError('');

    try {
      const userId = await getAuthenticatedUserId();
      const readAt = new Date().toISOString();
      const { error } = await supabase
        .from('notifications')
        .update({ read_at: readAt })
        .eq('id', notificationId)
        .eq('user_id', userId)
        .is('read_at', null);

      if (error) throw error;

      setNotifications((current) =>
        current.map((notification) =>
          notification.id === notificationId
            ? { ...notification, read_at: readAt }
            : notification
        )
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Could not mark this notification as read.'
      );
    } finally {
      actionInFlightRef.current = false;
      setProcessingId(null);
    }
  };

  const deleteNotification = async (notificationId: string) => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setProcessingId(`delete:${notificationId}`);
    setActionError('');

    try {
      const userId = await getAuthenticatedUserId();
      const { error } = await supabase
        .from('notifications')
        .delete()
        .eq('id', notificationId)
        .eq('user_id', userId);

      if (error) throw error;
      setNotifications((current) =>
        current.filter((notification) => notification.id !== notificationId)
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Could not delete this notification.'
      );
    } finally {
      actionInFlightRef.current = false;
      setProcessingId(null);
    }
  };

  const confirmDelete = (notificationId: string) => {
    Alert.alert(
      'Delete notification?',
      'This notification will be removed from your list.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void deleteNotification(notificationId),
        },
      ]
    );
  };

  const unreadCount = notifications.filter(
    (notification) => notification.read_at === null
  ).length;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} />

      <View style={styles.waveContainer} pointerEvents="none">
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
            opacity={0.2}
          />
          <Path
            d="M0 0 H400 V18 C325 48 265 10 195 30 C120 55 65 15 0 35 Z"
            fill={colors.gold}
            opacity={0.35}
          />
        </Svg>
      </View>

      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={22} color={colors.deepOcean} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>TRAVEL UPDATES</Text>
          <Text style={styles.title}>Notifications</Text>
          <Text style={styles.subtitle}>
            {unreadCount === 0
              ? 'You’re all caught up'
              : `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`}
          </Text>
        </View>
        <Ionicons
          name="notifications-outline"
          size={23}
          color={colors.teal}
        />
      </View>

      {actionError ? (
        <Text accessibilityRole="alert" style={styles.actionError}>
          {actionError}
        </Text>
      ) : null}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {loading ? (
          <View style={styles.statusCard}>
            <ActivityIndicator size="small" color={colors.teal} />
            <Text style={styles.statusText}>Loading notifications...</Text>
          </View>
        ) : loadError ? (
          <View style={styles.statusCard}>
            <View style={styles.statusIcon}>
              <Ionicons
                name="alert-circle-outline"
                size={29}
                color={colors.teal}
              />
            </View>
            <Text style={styles.statusTitle}>Could not load notifications</Text>
            <Text accessibilityRole="alert" style={styles.statusText}>
              {loadError}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void loadNotifications()}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : notifications.length === 0 ? (
          <View style={styles.statusCard}>
            <View style={styles.statusIcon}>
              <Ionicons
                name="notifications-off-outline"
                size={29}
                color={colors.teal}
              />
            </View>
            <Text style={styles.statusTitle}>No notifications yet</Text>
            <Text style={styles.statusText}>
              Connection requests, accepted requests and new messages will
              appear here.
            </Text>
          </View>
        ) : (
          notifications.map((notification) => {
            const actorName =
              notification.actor?.display_name?.trim() ||
              notification.actor?.username?.trim();
            const actorUsername = notification.actor?.username?.trim();
            const isMarkingRead = processingId === `read:${notification.id}`;
            const isDeleting = processingId === `delete:${notification.id}`;

            return (
              <View
                key={notification.id}
                style={[
                  styles.notificationCard,
                  notification.read_at === null && styles.unreadCard,
                ]}
              >
                <View style={styles.notificationIcon}>
                  <Ionicons
                    name={getNotificationIcon(notification.notification_type)}
                    size={21}
                    color={colors.teal}
                  />
                </View>

                <View style={styles.notificationBody}>
                  <View style={styles.notificationHeading}>
                    <Text style={styles.notificationTitle}>
                      {getNotificationTitle(notification.notification_type)}
                    </Text>
                    {notification.read_at === null ? (
                      <View style={styles.unreadDot} />
                    ) : null}
                  </View>
                  <Text style={styles.notificationMessage}>
                    {getNotificationMessage(
                      notification.notification_type,
                      notification.actor
                    )}
                  </Text>
                  {actorName && actorUsername && actorName !== actorUsername ? (
                    <Text style={styles.actorUsername}>
                      @{actorUsername}
                    </Text>
                  ) : null}
                  <Text style={styles.notificationTime}>
                    {formatNotificationTime(notification.created_at)}
                  </Text>

                  <View style={styles.actions}>
                    {notification.read_at === null ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Mark notification as read"
                        disabled={Boolean(processingId)}
                        onPress={() => void markAsRead(notification.id)}
                        style={styles.markReadButton}
                      >
                        {isMarkingRead ? (
                          <ActivityIndicator size="small" color={colors.teal} />
                        ) : (
                          <Text style={styles.markReadText}>Mark as read</Text>
                        )}
                      </Pressable>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Delete notification"
                      disabled={Boolean(processingId)}
                      onPress={() => confirmDelete(notification.id)}
                      style={styles.deleteButton}
                    >
                      {isDeleting ? (
                        <ActivityIndicator size="small" color={colors.coral} />
                      ) : (
                        <>
                          <Ionicons
                            name="trash-outline"
                            size={15}
                            color={colors.coral}
                          />
                          <Text style={styles.deleteText}>Delete</Text>
                        </>
                      )}
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    waveContainer: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 190,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 18,
      gap: 13,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: 14,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerText: {
      flex: 1,
    },
    eyebrow: {
      color: colors.teal,
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 1.8,
      marginBottom: 3,
    },
    title: {
      color: colors.deepOcean,
      fontSize: 25,
      fontWeight: '800',
    },
    subtitle: {
      color: colors.secondaryText,
      fontSize: 11,
      marginTop: 3,
    },
    content: {
      paddingHorizontal: 18,
      paddingBottom: 30,
      gap: 10,
    },
    actionError: {
      color: colors.coral,
      fontSize: 12,
      lineHeight: 18,
      paddingHorizontal: 20,
      marginBottom: 8,
    },
    statusCard: {
      minHeight: 160,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 18,
      padding: 22,
      gap: 9,
      marginTop: 24,
    },
    statusIcon: {
      width: 58,
      height: 58,
      borderRadius: 20,
      backgroundColor: colors.seaMist,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 3,
    },
    statusTitle: {
      color: colors.deepOcean,
      fontSize: 15,
      fontWeight: '800',
      textAlign: 'center',
    },
    statusText: {
      color: colors.secondaryText,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
    },
    retryButton: {
      marginTop: 5,
      backgroundColor: colors.teal,
      borderRadius: 14,
      paddingHorizontal: 16,
      paddingVertical: 9,
    },
    retryText: {
      color: colors.white,
      fontSize: 12,
      fontWeight: '700',
    },
    notificationCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      padding: 14,
      gap: 11,
    },
    unreadCard: {
      backgroundColor: colors.seaMist,
      borderColor: colors.teal,
    },
    notificationIcon: {
      width: 40,
      height: 40,
      borderRadius: 14,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    notificationBody: {
      flex: 1,
      minWidth: 0,
    },
    notificationHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    notificationTitle: {
      flex: 1,
      color: colors.deepOcean,
      fontSize: 13,
      fontWeight: '800',
    },
    unreadDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.teal,
    },
    notificationMessage: {
      color: colors.text,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 4,
    },
    actorUsername: {
      color: colors.secondaryText,
      fontSize: 10,
      marginTop: 3,
    },
    notificationTime: {
      color: colors.muted,
      fontSize: 10,
      marginTop: 6,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 9,
      minHeight: 28,
    },
    markReadButton: {
      minHeight: 28,
      justifyContent: 'center',
      paddingRight: 10,
    },
    markReadText: {
      color: colors.teal,
      fontSize: 11,
      fontWeight: '800',
    },
    deleteButton: {
      minHeight: 28,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingHorizontal: 6,
    },
    deleteText: {
      color: colors.coral,
      fontSize: 11,
      fontWeight: '700',
    },
  });
}
