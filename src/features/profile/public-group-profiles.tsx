import { MemberGallery } from '@/features/groups/member-gallery';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { SettingsButton as Button } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';

import { listPublicMemberProfiles, PublicProfileRequestError, type PublicMemberProfile } from './public-profile-api';
import { publicProfilePhotoEndpoint } from './profile-photo';

import { getMyProfile } from './my-profile-api';

export function PublicGroupProfiles({ count, token, groupId, refreshSession }: {
  count?: number;
  token: string;
  groupId: number;
  refreshSession: () => Promise<void>;
}) {
  const [result, setResult] = useState<{ revision: number; members: PublicMemberProfile[] }>();
  const [mine, setMine] = useState<number[]>([]);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const members = result?.revision === revision ? result.members : undefined;

  useFocusEffect(useCallback(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    setFailed(false);
    setResult(undefined);
    setMine([]);
    void getMyProfile(token, controller.signal).then(profile => {
      if (active && typeof profile !== 'string') setMine(profile.interests.map(item => item.id));
    }).catch(() => {
      // A missing comparison must not block public profiles.
    });
    void listPublicMemberProfiles(token, groupId, controller.signal).then((result) => {
      if (active) setResult({ revision, members: result.members });
    }).catch((error: unknown) => {
      if (!active) return;
      if (error instanceof PublicProfileRequestError && error.status === 401) void refreshSession();
      setFailed(true);
    });
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();

    };
  }, [groupId, refreshSession, revision, token]));

  if (failed) return <View>
    <ThemedText accessibilityRole="alert">멤버 프로필을 불러오지 못했어요.</ThemedText>
    <Button title="프로필 다시 시도" onPress={() => setRevision(value => value + 1)} />
  </View>;
  if (!members) return <ActivityIndicator accessibilityLabel="멤버 프로필 불러오는 중" />;
  if (!members.length) return <ThemedText type="small">공개 프로필이 없어요.</ThemedText>;
  return <MemberGallery token={token} count={count ?? members.length}
    members={members.map(({ nickname, bio, interests, profileImageKey, age, gender, isLeader }) => ({
      nickname, bio, interests, age, gender, leader: isLeader,
      common: interests.filter(item => mine.includes(item.id)),
      uri: publicProfilePhotoEndpoint(groupId, profileImageKey),
    }))} />;
}
