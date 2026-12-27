import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { interestIcons } from '@/components/interest-grid';
import { ThemedText } from '@/components/themed-text';
import { SignupColors } from '@/constants/theme';
import { publicProfilePhotoEndpoint } from '@/features/profile/profile-photo';
import { useTheme } from '@/hooks/use-theme';

import type { GroupCard } from './group-api';
import { GroupPhoto } from './group-photo';
import type { useHomeFavorites } from './use-home-favorites';

export function DiscoveryCard({ group, token, favorites }: {
  group: GroupCard;
  token: string;
  favorites: ReturnType<typeof useHomeFavorites>;
}) {
  const palette = [['#FFF0EB', '#FF866E'], ['#EDEBFF', '#9989ED'], ['#DEF6F1', '#51B8AA'], ['#FFF3DC', '#F2AB53']];
  const [backgroundColor, tintColor] = palette[group.id % palette.length];
  const theme = useTheme();
  const photos = group.memberProfileImageKeys?.slice(0, 3) ?? [];
  const extra = group.memberCount - photos.length;
  const saved = favorites.ids?.has(group.id) ?? false;
  const interests = group.interests.slice(0, 3);
  return (
    <View style={[styles.card, { borderColor: theme.backgroundElement, backgroundColor: theme.background }]}>
      <Link href={{ pathname: '/groups/[id]', params: { id: String(group.id) } }} asChild>
        <Pressable style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.75 : 1 })}>
          <View>
            {group.profileImageKey ? <GroupPhoto groupId={group.id} photoKey={group.profileImageKey} name={group.name} token={token} style={styles.cover} /> :
              <View style={[styles.cover, { backgroundColor, alignItems: 'center', justifyContent: 'center' }]}>
                <Image source={require('@/assets/images/auth/group-create.svg')} tintColor={tintColor} style={{ width: 56, height: 56 }} />
              </View>}
            {!!photos.length && <View style={styles.people}>
              {photos.map((key) => {
                const uri = publicProfilePhotoEndpoint(group.id, key);
                return uri && <Image key={key} source={{ uri, headers: { Authorization: 'Bearer ' + token } }}
                  cachePolicy="none" style={styles.avatar} />;
              })}
              {extra > 0 && <View style={styles.avatar}><ThemedText style={styles.extra}>+{extra}</ThemedText></View>}
            </View>}
          </View>
          <View style={styles.body}>
            <ThemedText numberOfLines={1} style={styles.name}>{group.name}</ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.meta}>
              {group.averageAge != null && '평균 ' + group.averageAge + '세 · '}{group.memberCount}명
            </ThemedText>
            {!!group.description && <ThemedText numberOfLines={2} style={styles.description}>{group.description}</ThemedText>}
            <View style={styles.footer}>
              {!!interests.length && <ThemedText accessibilityLabel={interests.map(i => i.name).join(', ')} style={styles.icons}>
                {interests.map(i => interestIcons.get(i.name) ?? '✨').join('')}
              </ThemedText>}
              <DiscoveryIcon name="pin" color={theme.textSecondary} size={13} />
              <ThemedText numberOfLines={1} themeColor="textSecondary" style={[styles.meta, { flexShrink: 1 }]}>{group.region.name}</ThemedText>
            </View>
          </View>
        </Pressable>
      </Link>
      <Pressable accessibilityRole="button" accessibilityLabel={group.name + (saved ? ' 관심 해제' : ' 관심 등록')}
        accessibilityState={{ selected: saved, disabled: !favorites.ids || favorites.saving != null }}
        disabled={!favorites.ids || favorites.saving != null} onPress={() => void favorites.toggle(group.id)} style={styles.action}>
        <View style={styles.heart}>
          {favorites.saving === group.id ? <ActivityIndicator color={SignupColors.accent} size="small" /> :
            <DiscoveryIcon name={saved ? 'saved' : 'heart'} color={saved ? SignupColors.accent : '#343942'} size={18} />}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, maxWidth: '49%', borderWidth: 1, borderRadius: 17, overflow: 'hidden' },
  cover: { width: '100%', aspectRatio: 4 / 3, borderRadius: 0 },
  people: { position: 'absolute', bottom: 8, left: 14, flexDirection: 'row' },
  avatar: { marginLeft: -5, width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: 'white', backgroundColor: '#626978', justifyContent: 'center' },
  extra: { fontSize: 11, lineHeight: 16, color: 'white', textAlign: 'center' },
  action: { position: 'absolute', top: 0, right: 0, width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  heart: { width: 31, height: 31, borderRadius: 16, backgroundColor: '#FFFFFFEF', alignItems: 'center', justifyContent: 'center' },
  body: { padding: 11, gap: 3, flex: 1 },
  name: { fontSize: 16, fontWeight: '700', lineHeight: 22 },
  meta: { fontSize: 12, lineHeight: 18 },
  description: { fontSize: 13, lineHeight: 19, marginVertical: 3 },
  footer: { marginTop: 'auto', paddingTop: 6, flexDirection: 'row', alignItems: 'center', gap: 2, justifyContent: 'flex-end' },
  icons: { marginRight: 'auto', fontSize: 15, lineHeight: 21 },
});
