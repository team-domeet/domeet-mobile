import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { interestIcons } from '@/components/interest-grid';
import { ThemedText } from '@/components/themed-text';
import { publicProfilePhotoEndpoint } from '@/features/profile/profile-photo';
import { useTheme } from '@/hooks/use-theme';

import type { GroupCard } from './group-api';
import { GroupPhoto } from './group-photo';

export function DiscoveryCard({ group, token }: {
  group: GroupCard;
  token: string;
}) {
  const palette = [['#FFF0EB', '#FF866E'], ['#EDEBFF', '#9989ED'], ['#DEF6F1', '#51B8AA'], ['#FFF3DC', '#F2AB53']];
  const [backgroundColor, tintColor] = palette[group.id % palette.length];
  const theme = useTheme();
  const photos = Array.from({ length: Math.min(group.memberCount, 3) }, (_, i) => group.memberProfileImageKeys?.[i]);
  const extra = group.memberCount - photos.length;
  const interests = group.interests.slice(0, 4);
  return (
    <View style={[styles.card, { borderColor: theme.backgroundElement, backgroundColor: theme.background }]}>
      <Link href={{ pathname: '/groups/[id]', params: { id: String(group.id) } }} asChild>
        <Pressable style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.75 : 1 })}>
          <View>
            {group.profileImageKey ? <GroupPhoto groupId={group.id} photoKey={group.profileImageKey} name={group.name} token={token} style={styles.cover} /> :
              <View style={[styles.cover, { backgroundColor, alignItems: 'center', justifyContent: 'center' }]}>
                <Image source={require('@/assets/images/auth/group-create.svg')} tintColor={tintColor} style={{ width: 44, height: 44 }} />
              </View>}
            {!!photos.length && <View accessible accessibilityLabel={group.memberCount + '명'} style={styles.people}>
              {photos.map((key, index) => {
                const uri = key && publicProfilePhotoEndpoint(group.id, key);
                return <View key={index} style={styles.avatar}>
                  <DiscoveryIcon name="user" size={13} color="#FFFFFF" />
                  {!!uri && <Image source={{ uri, headers: { Authorization: 'Bearer ' + token } }}
                    cachePolicy="none" style={StyleSheet.absoluteFill} />}
                </View>;
              })}
              {extra > 0 && <View style={styles.avatar}><ThemedText style={styles.extra}>+{extra}</ThemedText></View>}
            </View>}
          </View>
          <View style={styles.body}>
            <View style={styles.heading}>
              <ThemedText numberOfLines={1} style={styles.name}>{group.name}</ThemedText>
              <ThemedText accessibilityLabel={group.averageAge == null ? '평균 나이 미상' : '평균 ' + group.averageAge + '세'} themeColor="textSecondary" style={styles.meta}>
                {group.averageAge == null ? '나이 미상' : group.averageAge + '세'}
              </ThemedText>
            </View>
            {!!group.description && <ThemedText themeColor="textSecondary" numberOfLines={3} style={styles.description}>{group.description}</ThemedText>}
            <View style={styles.footer}>
              {!!interests.length && <ThemedText accessibilityLabel={interests.map(i => i.name).join(', ')} style={styles.icons}>
                {interests.map(i => interestIcons.get(i.name) ?? '✨').join('')}
              </ThemedText>}
              <View style={[styles.region, { borderColor: theme.backgroundElement }]}>
                <DiscoveryIcon name="pin" color={theme.text} size={12} />
                <ThemedText numberOfLines={1} style={styles.regionName}>{group.region.name}</ThemedText>
              </View>
            </View>
          </View>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, maxWidth: '49%', borderWidth: 1, borderRadius: 17, overflow: 'hidden' },
  cover: { width: '100%', aspectRatio: 2, borderRadius: 0 },
  people: { position: 'absolute', top: 7, right: 7, flexDirection: 'row' },
  avatar: { marginLeft: -4, width: 20, height: 20, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: 'white', backgroundColor: '#707889CA', justifyContent: 'center', alignItems: 'center' },
  extra: { fontSize: 10, lineHeight: 14, color: 'white' },
  body: { padding: 8, gap: 5, flex: 1 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { flex: 1, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  meta: { fontSize: 11, lineHeight: 16 },
  description: { fontSize: 12, lineHeight: 17 },
  footer: { marginTop: 'auto', flexDirection: 'row', alignItems: 'center', gap: 3, justifyContent: 'flex-end' },
  icons: { marginRight: 'auto', fontSize: 14, lineHeight: 20 },
  region: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 5, paddingVertical: 3, borderRadius: 14, borderWidth: 1 },
  regionName: { flexShrink: 1, fontSize: 10, fontWeight: '600', lineHeight: 14 },
});
