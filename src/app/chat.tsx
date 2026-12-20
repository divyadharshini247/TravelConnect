
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Modal,
    Platform,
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

import { supabase } from '../lib/supabase';

const COLORS = {
  navy: '#042242',
  teal: '#087E83',
  deepOcean: '#064F54',
  seaMist: '#D8E9E4',
  coral: '#E66B42',
  white: '#FFFFFF',
  background: '#D7CDCD',
  muted: '#777873',
  border: '#DEDCD6',
};

const DELETED_MESSAGE = 'This message was deleted';

type Message = {
  id: string;
  text: string;
  time: string;
  sent: boolean;
  createdAt: string;
  isDeleted: boolean;
};

type MessageRow = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  deleted_at: string | null;
};

function formatMessageTime(timestamp: string) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';

  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function parseMessageRow(value: unknown): MessageRow | null {
  if (!value || typeof value !== 'object') return null;

  const row = value as Record<string, unknown>;
  if (
    typeof row.id !== 'string' ||
    typeof row.sender_id !== 'string' ||
    typeof row.body !== 'string' ||
    typeof row.created_at !== 'string' ||
    (row.deleted_at !== null &&
      row.deleted_at !== undefined &&
      typeof row.deleted_at !== 'string')
  ) {
    return null;
  }

  return {
    id: row.id,
    sender_id: row.sender_id,
    body: row.body,
    created_at: row.created_at,
    deleted_at:
      typeof row.deleted_at === 'string' ? row.deleted_at : null,
  };
}

function toMessage(row: MessageRow, currentUserId: string | null): Message {
  const isDeleted = row.deleted_at !== null;

  return {
    id: row.id,
    text: isDeleted ? DELETED_MESSAGE : row.body,
    time: formatMessageTime(row.created_at),
    sent: row.sender_id === currentUserId,
    createdAt: row.created_at,
    isDeleted,
  };
}

function mergeMessages(current: Message[], updates: Message[]) {
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const message of updates) byId.set(message.id, message);

  return [...byId.values()].sort(
    (first, second) =>
      first.createdAt.localeCompare(second.createdAt) ||
      first.id.localeCompare(second.id)
  );
}

export default function ChatScreen() {
  const router = useRouter();

  const params = useLocalSearchParams<{
    conversation_id?: string;
    other_user_id?: string;
    name?: string;
    avatar?: string;
  }>();

  const conversationId =
    typeof params.conversation_id === 'string' ? params.conversation_id : '';
  const chatName =
    typeof params.name === 'string' && params.name ? params.name : 'Traveler';
  const chatAvatar =
    typeof params.avatar === 'string' && params.avatar
      ? params.avatar
      : '🧑🏻‍🚀';

  const [message, setMessage] = useState('');
  const [chatNotice, setChatNotice] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [refreshingMessages, setRefreshingMessages] = useState(false);
  const [messageError, setMessageError] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [unsendingMessageId, setUnsendingMessageId] = useState<string | null>(
    null
  );
  const [activeMessageActionId, setActiveMessageActionId] = useState<
    string | null
  >(null);
  const [confirmingUnsend, setConfirmingUnsend] = useState(false);
  const messageRequestId = useRef(0);
  const messageLoadCount = useRef(0);
  const messageRefreshInFlight = useRef(false);
  const currentUserId = useRef<string | null>(null);
  const unsendingMessageInFlight = useRef(false);

  const markConversationRead = useCallback(async () => {
    if (!conversationId) return;

    try {
      const { error } = await supabase.rpc('mark_conversation_read', {
        p_conversation_id: conversationId,
      });
      if (error) throw error;
    } catch (error) {
      setChatNotice(
        error instanceof Error
          ? `Could not update conversation status: ${error.message}`
          : 'Could not update conversation status.'
      );
    }
  }, [conversationId]);

  const loadMessages = useCallback(async () => {
    messageLoadCount.current += 1;
    const requestId = ++messageRequestId.current;
    setLoadingMessages(true);
    setMessageError('');
    setChatNotice('');

    try {
      if (!conversationId) {
        throw new Error(
          'This conversation could not be identified. Return to Messages and open it again.'
        );
      }

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) throw new Error('Sign in again to view this conversation.');
      currentUserId.current = user.id;

      const { data, error } = await supabase
        .from('messages')
        .select('id, sender_id, body, created_at, deleted_at')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true });

      if (error) throw error;
      if (!Array.isArray(data)) {
        throw new Error('The conversation returned an unexpected response.');
      }

      if (requestId === messageRequestId.current) {
        const loadedMessages = (data as MessageRow[]).map((row) =>
          toMessage(row, user.id)
        );
        setMessages((current) => mergeMessages(current, loadedMessages));
        await markConversationRead();
      }
    } catch (error) {
      if (requestId === messageRequestId.current) {
        setMessageError(
          error instanceof Error
            ? error.message
            : 'Could not load messages. Please try again.'
        );
      }
    } finally {
      if (requestId === messageRequestId.current) {
        setLoadingMessages(false);
      }
      messageLoadCount.current -= 1;
    }
  }, [conversationId, markConversationRead]);

  const applyRealtimeMessage = useCallback(
    (value: unknown, isNewMessage: boolean) => {
      const row = parseMessageRow(value);
      if (!row) {
        setChatNotice(
          isNewMessage
            ? 'A new message could not be displayed. Pull to refresh.'
            : 'A message update could not be displayed. Pull to refresh.'
        );
        return;
      }

      setMessages((current) =>
        mergeMessages(current, [toMessage(row, currentUserId.current)])
      );

      if (row.deleted_at) {
        setActiveMessageActionId((current) =>
          current === row.id ? null : current
        );
      }

      if (isNewMessage && row.sender_id !== currentUserId.current) {
        void markConversationRead();
      }
    },
    [markConversationRead]
  );

  useFocusEffect(
    useCallback(() => {
      setMessages([]);
      void loadMessages();

      const channel = conversationId
        ? supabase
            .channel(`conversation:${conversationId}`)
            .on(
              'postgres_changes',
              {
                event: 'INSERT',
                schema: 'public',
                table: 'messages',
                filter: `conversation_id=eq.${conversationId}`,
              },
              (payload) => applyRealtimeMessage(payload.new, true)
            )
            .on(
              'postgres_changes',
              {
                event: 'UPDATE',
                schema: 'public',
                table: 'messages',
                filter: `conversation_id=eq.${conversationId}`,
              },
              (payload) => applyRealtimeMessage(payload.new, false)
            )
            .subscribe((status, error) => {
              if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                setChatNotice(
                  error?.message ||
                    'Live message updates are unavailable. Pull to refresh.'
                );
              }
            })
        : null;

      return () => {
        messageRequestId.current += 1;
        if (channel) void supabase.removeChannel(channel);
      };
    }, [applyRealtimeMessage, conversationId, loadMessages])
  );

  const refreshMessages = useCallback(async () => {
    if (messageRefreshInFlight.current || messageLoadCount.current > 0) return;
    messageRefreshInFlight.current = true;
    setRefreshingMessages(true);

    try {
      await loadMessages();
    } finally {
      messageRefreshInFlight.current = false;
      setRefreshingMessages(false);
    }
  }, [loadMessages]);

  const sendMessage = async () => {
    const trimmedMessage = message.trim();

    if (!trimmedMessage || sendingMessage || !conversationId) return;

    setSendingMessage(true);
    setChatNotice('');

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) throw new Error('Sign in again before sending a message.');

      const { data, error } = await supabase
        .from('messages')
        .insert({
          conversation_id: conversationId,
          sender_id: user.id,
          body: trimmedMessage,
        })
        .select('id, sender_id, body, created_at, deleted_at')
        .single();

      if (error) throw error;
      if (!data) throw new Error('Your message was not returned after sending.');

      const sentMessage = data as MessageRow;
      setMessages((previous) =>
        mergeMessages(previous, [toMessage(sentMessage, user.id)])
      );
      setMessage('');
    } catch (error) {
      setChatNotice(
        error instanceof Error
          ? error.message
          : 'Could not send your message. Please try again.'
      );
    } finally {
      setSendingMessage(false);
    }
  };

  const unsendMessage = async (messageId: string) => {
    if (unsendingMessageInFlight.current) return;

    unsendingMessageInFlight.current = true;
    setUnsendingMessageId(messageId);
    setChatNotice('');

    try {
      const { error } = await supabase.rpc('unsend_message', {
        p_message_id: messageId,
      });
      if (error) throw error;

      setMessages((current) =>
        current.map((item) =>
          item.id === messageId
            ? { ...item, text: DELETED_MESSAGE, isDeleted: true }
            : item
        )
      );
    } catch (error) {
      setChatNotice(
        error instanceof Error
          ? `Could not unsend message: ${error.message}`
          : 'Could not unsend message. Please try again.'
      );
    } finally {
      unsendingMessageInFlight.current = false;
      setUnsendingMessageId(null);
    }
  };

  const closeMessageActions = () => {
    setActiveMessageActionId(null);
    setConfirmingUnsend(false);
  };

  const showMessageActions = (messageId: string) => {
    setActiveMessageActionId(messageId);
    setConfirmingUnsend(false);
  };

  const copySelectedMessage = async () => {
    const selectedMessage = messages.find(
      (item) => item.id === activeMessageActionId
    );
    closeMessageActions();
    if (!selectedMessage || selectedMessage.isDeleted) return;

    try {
      await Clipboard.setStringAsync(selectedMessage.text);
      setChatNotice('Message copied to clipboard.');
    } catch (error) {
      setChatNotice(
        error instanceof Error
          ? `Could not copy message: ${error.message}`
          : 'Could not copy message. Please try again.'
      );
    }
  };

  const confirmUnsendSelectedMessage = () => {
    const messageId = activeMessageActionId;
    closeMessageActions();
    if (messageId) void unsendMessage(messageId);
  };

  const handleAttachment = (type: string) => {
    setChatNotice(`${type} sharing will be available in a future update.`);
  };

  const selectedActionMessage = messages.find(
    (item) => item.id === activeMessageActionId
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 5 : 0}
      >
        {/* HEADER */}
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <Ionicons
              name="arrow-back"
              size={24}
              color={COLORS.navy}
            />
          </Pressable>

          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{chatAvatar}</Text>
          </View>

          <View style={styles.headerInfo}>
            <Text style={styles.username}>{chatName}</Text>
            <Text style={styles.headerSubtitle}>
              TravelConnect
            </Text>
          </View>

          <Pressable
            onPress={() =>
              setChatNotice('More chat options will be available in a future update.')
            }
            style={styles.moreButton}
          >
            <Ionicons
              name="ellipsis-vertical"
              size={22}
              color={COLORS.navy}
            />
          </Pressable>
        </View>

        {chatNotice ? (
          <Text accessibilityRole="alert" style={styles.inlineNotice}>
            {chatNotice}
          </Text>
        ) : null}

        {/* MESSAGES */}
        <ScrollView
          style={styles.chatArea}
          contentContainerStyle={styles.chatContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshingMessages}
              onRefresh={() => void refreshMessages()}
              tintColor={COLORS.navy}
              colors={[COLORS.navy]}
              progressBackgroundColor={COLORS.white}
            />
          }
        >
          <Text style={styles.dateLabel}>CONVERSATION</Text>

          {loadingMessages ? (
            <View style={styles.statusContainer}>
              <ActivityIndicator size="small" color={COLORS.navy} />
              <Text style={styles.statusText}>Loading messages...</Text>
            </View>
          ) : messageError ? (
            <View style={styles.statusContainer}>
              <Text accessibilityRole="alert" style={styles.statusText}>
                {messageError}
              </Text>
              <Pressable
                accessibilityRole="button"
                style={styles.retryButton}
                onPress={() => void loadMessages()}
              >
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : messages.length === 0 ? (
            <Text style={styles.statusText}>No messages yet. Say hello!</Text>
          ) : (
            messages.map((item) => (
              <View
                key={item.id}
                style={[
                  styles.messageRow,
                  item.sent ? styles.sentRow : styles.receivedRow,
                ]}
              >
                <Pressable
                  style={[
                    styles.messageBubble,
                    item.sent ? styles.sentBubble : styles.receivedBubble,
                  ]}
                  onLongPress={
                    item.sent &&
                    !item.isDeleted &&
                    unsendingMessageId !== item.id
                      ? () => showMessageActions(item.id)
                      : undefined
                  }
                  accessibilityRole={
                    item.sent && !item.isDeleted ? 'button' : undefined
                  }
                >
                  <Text
                    style={[
                      styles.messageText,
                      item.sent ? styles.sentText : styles.receivedText,
                    ]}
                  >
                    {item.text}
                  </Text>

                  <Text
                    style={[
                      styles.messageTime,
                      item.sent ? styles.sentTime : styles.receivedTime,
                    ]}
                  >
                    {item.time}
                  </Text>
                </Pressable>
              </View>
            ))
          )}
        </ScrollView>

        {/* MESSAGE INPUT */}
        <View style={styles.inputArea}>
          <View style={styles.attachmentRow}>
            <Pressable
              onPress={() => handleAttachment('Photo')}
              style={styles.attachmentButton}
            >
              <Ionicons
                name="image-outline"
                size={22}
                color={COLORS.navy}
              />
            </Pressable>

            <Pressable
              onPress={() => handleAttachment('Video')}
              style={styles.attachmentButton}
            >
              <Ionicons
                name="videocam-outline"
                size={22}
                color={COLORS.navy}
              />
            </Pressable>
          </View>

          <View style={styles.inputRow}>
            <TextInput
              style={styles.textInput}
              placeholder="Type a message..."
              placeholderTextColor={COLORS.muted}
              value={message}
              onChangeText={setMessage}
              multiline
            />

            <Pressable
              style={[
                styles.sendButton,
                (sendingMessage || !message.trim() || !conversationId) &&
                  styles.sendButtonDisabled,
              ]}
              disabled={sendingMessage || !message.trim() || !conversationId}
              onPress={() => void sendMessage()}
            >
              {sendingMessage ? (
                <ActivityIndicator size="small" color={COLORS.white} />
              ) : (
                <Ionicons name="send" size={19} color={COLORS.white} />
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      <Modal
        visible={
          activeMessageActionId !== null &&
          selectedActionMessage !== undefined &&
          !selectedActionMessage.isDeleted
        }
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closeMessageActions}
      >
        <View style={styles.messageActionOverlay}>
          <Pressable
            accessibilityLabel="Close message actions"
            style={StyleSheet.absoluteFill}
            onPress={closeMessageActions}
          />

          <View style={styles.messageActionCard}>
            {confirmingUnsend ? (
              <>
                <View style={styles.confirmIcon}>
                  <Ionicons
                    name="trash-outline"
                    size={22}
                    color={COLORS.coral}
                  />
                </View>
                <Text style={styles.confirmTitle}>Unsend this message?</Text>
                <Text style={styles.confirmDescription}>
                  This will remove the message for everyone. This cannot be
                  undone.
                </Text>
                <View style={styles.confirmActions}>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.confirmCancelButton}
                    onPress={closeMessageActions}
                  >
                    <Text style={styles.confirmCancelText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.confirmUnsendButton}
                    onPress={confirmUnsendSelectedMessage}
                  >
                    <Text style={styles.confirmUnsendText}>Unsend</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <View style={styles.messageActionHeader}>
                  <View style={styles.messageActionBadge}>
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={18}
                      color={COLORS.teal}
                    />
                  </View>
                  <View style={styles.messageActionHeaderText}>
                    <Text style={styles.messageActionEyebrow}>
                      MESSAGE ACTIONS
                    </Text>
                    <Text
                      numberOfLines={2}
                      style={styles.messageActionPreview}
                    >
                      {selectedActionMessage?.text}
                    </Text>
                  </View>
                </View>

                <View style={styles.messageActionDivider} />

                <Pressable
                  accessibilityRole="button"
                  style={styles.messageActionRow}
                  onPress={() => void copySelectedMessage()}
                >
                  <Ionicons
                    name="copy-outline"
                    size={20}
                    color={COLORS.deepOcean}
                  />
                  <Text style={styles.messageActionText}>Copy</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  style={styles.messageActionRow}
                  onPress={() => setConfirmingUnsend(true)}
                >
                  <Ionicons
                    name="trash-outline"
                    size={20}
                    color={COLORS.coral}
                  />
                  <Text
                    style={[
                      styles.messageActionText,
                      styles.messageActionDestructive,
                    ]}
                  >
                    Unsend
                  </Text>
                </Pressable>

                <View style={styles.messageActionDivider} />

                <Pressable
                  accessibilityRole="button"
                  style={styles.messageActionCancel}
                  onPress={closeMessageActions}
                >
                  <Text style={styles.messageActionCancelText}>Cancel</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  keyboard: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backButton: {
    marginRight: 12,
  },
  avatar: {
    width: 43,
    height: 43,
    borderRadius: 22,
    backgroundColor: COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 24,
  },
  headerInfo: {
    flex: 1,
    marginLeft: 11,
  },
  username: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.navy,
  },
  headerSubtitle: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 3,
  },
  moreButton: {
    padding: 7,
  },
  inlineNotice: {
    color: COLORS.navy,
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  chatArea: {
    flex: 1,
  },
  chatContent: {
    padding: 18,
    paddingBottom: 25,
  },
  dateLabel: {
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
    marginVertical: 15,
  },
  statusContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingVertical: 18,
  },
  statusText: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: COLORS.navy,
    borderRadius: 14,
    paddingHorizontal: 15,
    paddingVertical: 9,
  },
  retryText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  messageRow: {
    flexDirection: 'row',
    marginBottom: 14,
  },
  sentRow: {
    justifyContent: 'flex-end',
  },
  receivedRow: {
    justifyContent: 'flex-start',
  },
  messageBubble: {
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
  },
  sentBubble: {
    backgroundColor: COLORS.navy,
    borderBottomRightRadius: 4,
  },
  receivedBubble: {
    backgroundColor: COLORS.white,
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 21,
  },
  sentText: {
    color: COLORS.white,
  },
  receivedText: {
    color: COLORS.navy,
  },
  messageTime: {
    fontSize: 10,
    textAlign: 'right',
    marginTop: 5,
  },
  sentTime: {
    color: '#D7CDCD',
  },
  receivedTime: {
    color: COLORS.muted,
  },
  messageActionOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(4, 34, 66, 0.34)',
  },
  messageActionCard: {
    width: '100%',
    maxWidth: 340,
    padding: 18,
    borderRadius: 24,
    backgroundColor: COLORS.white,
    shadowColor: COLORS.navy,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 22,
    elevation: 14,
  },
  messageActionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 14,
  },
  messageActionBadge: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: COLORS.seaMist,
  },
  messageActionHeaderText: {
    flex: 1,
  },
  messageActionEyebrow: {
    color: COLORS.teal,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginBottom: 4,
  },
  messageActionPreview: {
    color: COLORS.navy,
    fontSize: 13,
    lineHeight: 18,
  },
  messageActionDivider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  messageActionRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 8,
  },
  messageActionText: {
    color: COLORS.deepOcean,
    fontSize: 14,
    fontWeight: '700',
  },
  messageActionDestructive: {
    color: COLORS.coral,
  },
  messageActionCancel: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
    marginTop: 12,
    borderRadius: 14,
    backgroundColor: COLORS.seaMist,
  },
  messageActionCancelText: {
    color: COLORS.deepOcean,
    fontSize: 13,
    fontWeight: '700',
  },
  confirmIcon: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 12,
    borderRadius: 17,
    backgroundColor: '#FCEBE6',
  },
  confirmTitle: {
    color: COLORS.navy,
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  confirmDescription: {
    marginTop: 8,
    color: COLORS.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  confirmCancelButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: COLORS.seaMist,
  },
  confirmCancelText: {
    color: COLORS.deepOcean,
    fontSize: 13,
    fontWeight: '700',
  },
  confirmUnsendButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: COLORS.coral,
  },
  confirmUnsendText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '800',
  },
  inputArea: {
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  attachmentRow: {
    flexDirection: 'row',
    marginBottom: 8,
    gap: 18,
  },
  attachmentButton: {
    padding: 5,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 9,
  },
  textInput: {
    flex: 1,
    minHeight: 46,
    maxHeight: 110,
    backgroundColor: COLORS.white,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: COLORS.navy,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sendButton: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: COLORS.navy,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    opacity: 0.55,
  },
});
