import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { getApiErrorMessage, selectAccount } from '../api/authApi';
import { palette } from '../careermap-data';

function accountName(account) {
  const name = [account.firstName, account.lastName].filter(Boolean).join(' ').trim();
  return name || account.username || 'Unnamed account';
}

function accountKind(account) {
  if (account.type === 'institute') {
    return account.instituteName ? `Student · ${account.instituteName}` : 'Institute student';
  }
  return 'Normal user';
}

/**
 * "Choose an account" popup.
 * - At login: one email / mobile number belongs to several accounts. `choice` is the login response
 *   ({ accounts, selectionToken }) and picking calls /auth/select-account.
 * - From the header "Switch account": pass `onSelect(account)` (returns the login response of the
 *   chosen account). The account in use (`account.current`) is shown but can't be picked.
 * `onLoggedIn(response)` receives the normal login response (tokens + user) of the chosen account.
 */
export default function AccountPickerModal({
  choice,
  dark = false,
  onLoggedIn,
  onCancel,
  onSelect,
  title = 'Choose an account',
  description,
}) {
  const [loadingId, setLoadingId] = useState(null);
  const [error, setError] = useState('');
  const accounts = choice?.accounts || [];

  const close = () => {
    if (loadingId) {
      return;
    }
    setError('');
    onCancel?.();
  };

  const pick = async (account) => {
    try {
      setLoadingId(account.id);
      setError('');
      const response = onSelect
        ? await onSelect(account)
        : await selectAccount(choice.selectionToken, account.id);
      setLoadingId(null);
      onLoggedIn?.(response);
    } catch (err) {
      setLoadingId(null);
      setError(getApiErrorMessage(err, 'Could not log in to this account. Please try again.'));
    }
  };

  return (
    <Modal visible={Boolean(choice)} transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 22, backgroundColor: 'rgba(0,0,0,0.5)' }}>
        <View style={{ maxHeight: '80%', borderRadius: 18, padding: 20, backgroundColor: dark ? '#111' : '#fff' }}>
          <Text style={{ fontSize: 19, fontWeight: '800', color: dark ? '#fff' : palette.text }}>{title}</Text>
          <Text style={{ marginTop: 4, marginBottom: 14, fontSize: 13, color: dark ? '#b7aeb9' : palette.muted }}>
            {description || choice?.message || 'More than one account uses these details. Pick the one you want to log in to.'}
          </Text>

          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10 }}>
            {accounts.map((account) => {
              const isCurrent = Boolean(account.current);
              return (
                <Pressable
                  key={account.id}
                  disabled={Boolean(loadingId) || isCurrent}
                  onPress={() => pick(account)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    borderWidth: isCurrent ? 1.5 : 1,
                    borderColor: isCurrent ? palette.primary : dark ? '#2a2a2a' : palette.border,
                    borderRadius: 14,
                    padding: 14,
                    opacity: loadingId && loadingId !== account.id ? 0.5 : 1,
                    backgroundColor: pressed && !isCurrent ? (dark ? '#1a1a1a' : palette.surface) : dark ? '#080808' : palette.card,
                  })}
                >
                  <View
                    style={{
                      height: 38,
                      width: 38,
                      borderRadius: 19,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: account.type === 'institute' ? '#f3e8ff' : '#fde8ea',
                    }}
                  >
                    <Ionicons
                      name={account.type === 'institute' ? 'school-outline' : 'person-outline'}
                      size={18}
                      color={account.type === 'institute' ? palette.purple : palette.primary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: dark ? '#fff' : palette.text }} numberOfLines={1}>
                      {accountName(account)}
                    </Text>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: dark ? '#b7aeb9' : palette.muted }} numberOfLines={1}>
                      {accountKind(account)}
                    </Text>
                    {account.email ? (
                      <Text style={{ fontSize: 12, color: dark ? '#8f8792' : palette.muted }} numberOfLines={1}>
                        {account.email}
                      </Text>
                    ) : null}
                  </View>
                  {isCurrent ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Ionicons name="checkmark-circle" size={16} color={palette.primary} />
                      <Text style={{ fontSize: 12, fontWeight: '800', color: palette.primary }}>Current</Text>
                    </View>
                  ) : loadingId === account.id ? (
                    <ActivityIndicator size="small" color={palette.primary} />
                  ) : (
                    <Ionicons name="chevron-forward" size={18} color={palette.muted} />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>

          {error ? (
            <Text style={{ marginTop: 12, fontSize: 12, fontWeight: '700', color: palette.danger }}>{error}</Text>
          ) : null}

          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 14 }}>
            <Pressable onPress={close} disabled={Boolean(loadingId)} style={{ paddingHorizontal: 14, paddingVertical: 10 }}>
              <Text style={{ color: palette.primary, fontWeight: '700' }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
