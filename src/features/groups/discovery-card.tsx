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

export function DiscoveryCard({ group, token, preview }: {
  group: GroupCard;
  token: string;
  preview?: { cover: string; avatars: string[] };
}) {
  const palette = [['#FFF0EB', '#FF866E'], ['#EDEBFF', '#9989ED'], ['#DEF6F1', '#51B8AA'], ['#FFF3DC', '#F2AB53']];
  const [backgroundColor, tintColor] = palette[group.id % palette.length];
  const theme = useTheme();
  const photos = Array.from({ length: Math.min(group.memberCount, 3) }, (_, i) => group.memberProfileImageKeys?.[i]);
  const extra = group.memberCount - photos.length;
  const age = group.averageAge == null ? null : Math.round(group.averageAge);
  const interests = group.interests.slice(0, 3);
  return (
    <View style={[styles.card, { borderColor: theme.backgroundElement, backgroundColor: theme.background }]}>
      <CardLink age={age} id={group.id} preview={!!preview}>
        <Pressable style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.75 : 1 })}>
          <View>
            {preview ? <Image source={{ uri: preview.cover }} style={styles.cover} /> : group.profileImageKey ? <GroupPhoto groupId={group.id} photoKey={group.profileImageKey} name={group.name} token={token} style={styles.cover} /> :
              <View style={[styles.cover, { backgroundColor, alignItems: 'center', justifyContent: 'center' }]}>
                <Image source={require('@/assets/images/auth/group-create.svg')} tintColor={tintColor} style={{ width: 44, height: 44 }} />
              </View>}
            {!!photos.length && <View accessible accessibilityLabel={group.memberCount + '명'} style={styles.people}>
              {photos.map((key, index) => {
                const uri = !preview && key && publicProfilePhotoEndpoint(group.id, key);
                return <View key={index} style={styles.avatar}>
                  <DiscoveryIcon name="user" size={13} color="#FFFFFF" />
                  {preview && <Image source={{ uri: preview.avatars[index] }} style={StyleSheet.absoluteFill} />}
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
              <ThemedText accessibilityLabel={age == null ? '평균 나이 미상' : '평균 ' + age + '세'} themeColor="textSecondary" style={styles.meta}>
                {age == null ? '나이 미상' : age + '세'}
              </ThemedText>
            </View>
            {!!group.description && <ThemedText themeColor="textSecondary" numberOfLines={3} style={styles.description}>{group.description}</ThemedText>}
            <View style={styles.footer}>
              {!!interests.length && <View accessible accessibilityLabel={interests.map(i => i.name).join(', ')} style={styles.icons}>
                {interests.map(i => <ThemedText key={i.id} style={styles.icon}>{interestIcons.get(i.name) ?? '✨'}</ThemedText>)}
              </View>}
              <View style={[styles.region, { borderColor: theme.backgroundElement }]}>
                <DiscoveryIcon name="pin" color={theme.text} size={12} />
                <ThemedText numberOfLines={1} style={styles.regionName}>{group.region.name}</ThemedText>
              </View>
            </View>
          </View>
        </Pressable>
      </CardLink>
    </View>
  );
}

function CardLink({ age, id, preview, children }: { age: number | null; id: number; preview: boolean; children: React.ReactElement }) {
  return <Link href={{ pathname: '/groups/[id]', params: { id: preview ? "preview-"+id : String(id), ...(age && { age: String(age) }) } }} asChild>{children}</Link>;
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
  icons: { marginRight: 'auto', flexDirection: 'row', alignItems: 'center', gap: 3 },
  icon: { fontSize: 13, lineHeight: 20 },
  region: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4, paddingVertical: 3, borderRadius: 14, borderWidth: 1 },
  regionName: { flexShrink: 1, fontSize: 10, fontWeight: '600', lineHeight: 14 },
});
