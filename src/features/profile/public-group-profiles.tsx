import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Button, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

import { listPublicMemberProfiles, PublicProfileRequestError, type PublicMemberProfile } from './public-profile-api';
import { ProfilePhoto, publicProfilePhotoEndpoint } from './profile-photo';

export function PublicGroupProfiles({ token, groupId, refreshSession }: {
  token: string;
  groupId: number;
  refreshSession: () => Promise<void>;
}) {
  const [result, setResult] = useState<{ revision: number; members: PublicMemberProfile[] }>();
  const [selected, setSelected] = useState<PublicMemberProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const members = result?.revision === revision ? result.members : undefined;

  useFocusEffect(useCallback(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    setFailed(false);
    setResult(undefined);
    void listPublicMemberProfiles(token, groupId, controller.signal).then((result) => {
      if (active) setResult({ revision, members: result.members });
    }).catch((error: unknown) => {
      if (!active) return;
      if (error instanceof PublicProfileRequestError && error.status === 401) void refreshSession();
      setFailed(true);
    }).finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
      setSelected(null);
    };
  }, [groupId, refreshSession, revision, token]));

  return (
    <View style={styles.section}>
      <ThemedText type="smallBold">구성원 프로필</ThemedText>
      {failed ? (
        <>
          <ThemedText accessibilityRole="alert">구성원 프로필을 불러오지 못했어요.</ThemedText>
          <Button title="프로필 다시 시도" onPress={() => setRevision((value) => value + 1)} />
        </>
      ) : !members ? <ActivityIndicator accessibilityLabel="구성원 프로필 불러오는 중" /> :
        members.length === 0 ? <ThemedText type="small">공개 프로필이 없어요.</ThemedText> : (
          <View style={styles.members}>
            {members.map((member, index) => (
              <Pressable key={index} accessibilityRole="button" accessibilityLabel={`${member.nickname} 프로필 보기`}
                onPress={() => setSelected(member)}>
                <ThemedView type="backgroundSelected" style={styles.member}>
                  <ProfilePhoto key={member.profileImageKey} uri={publicProfilePhotoEndpoint(groupId, member.profileImageKey)}
                    token={token} label={`${member.nickname} 프로필 사진`} size={48} />
                  <ThemedText type="smallBold">{member.nickname}</ThemedText>
                </ThemedView>
              </Pressable>
            ))}
          </View>
        )}
      {selected && (
        <Modal animationType="slide" onRequestClose={() => setSelected(null)}>
          <ThemedView style={styles.screen}>
            <SafeAreaView style={styles.screen}>
              <ScrollView contentContainerStyle={styles.detail}>
                <Button title="닫기" onPress={() => setSelected(null)} />
                <ProfilePhoto key={selected.profileImageKey} uri={publicProfilePhotoEndpoint(groupId, selected.profileImageKey)}
                  token={token} label={`${selected.nickname} 프로필 사진`} size={112} />
                <ThemedText type="subtitle" accessibilityRole="header">{selected.nickname}</ThemedText>
                {selected.bio ? <ThemedText>{selected.bio}</ThemedText> : null}
                <ThemedText type="smallBold">관심사</ThemedText>
                <ThemedText>{selected.interests.map(({ name }) => name).join(' · ') || '공개된 관심사가 없어요.'}</ThemedText>
              </ScrollView>
            </SafeAreaView>
          </ThemedView>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  section: { gap: Spacing.two },
  members: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  member: { padding: Spacing.two, borderRadius: Spacing.two },
  detail: { flexGrow: 1, padding: Spacing.four, gap: Spacing.three },
});
