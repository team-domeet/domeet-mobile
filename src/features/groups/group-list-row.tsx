import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { ThemedText } from '@/components/themed-text';
import { SignupColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { FavoriteGroup, RecentGroup } from './group-api';
import { GroupPhoto } from './group-photo';

export function GroupListRow({ group, token, disabled, onRemove }: {
  group: RecentGroup | FavoriteGroup; token: string; disabled: boolean; onRemove: () => void;
}) {
  const theme = useTheme();
  const recent = 'viewedAt' in group;
  return (
    <View style={[styles.row, { borderColor: theme.backgroundElement }]}>
      <Link href={{ pathname: '/groups/[id]', params: { id: String(group.groupId) } }} asChild>
        <Pressable style={styles.link} accessibilityRole="link">
          <GroupPhoto groupId={group.groupId} photoKey={group.profileImageKey} name={group.name} token={token} style={styles.photo} />
          <View style={styles.info}>
            <ThemedText numberOfLines={1} style={styles.name}>{group.name}</ThemedText>
            <ThemedText numberOfLines={1} type="small" themeColor="textSecondary">{group.region.name} · {group.memberCount}명</ThemedText>
            {recent && <ThemedText themeColor="textSecondary" style={styles.date}>
              {new Date(group.viewedAt).toLocaleDateString('ko-KR')}
            </ThemedText>}
          </View>
        </Pressable>
      </Link>
      <Pressable accessibilityRole="button" accessibilityLabel={group.name + (recent ? ' 최근 기록 삭제' : ' 좋아요 취소')}
        disabled={disabled} onPress={onRemove} style={({ pressed }) => [styles.action, (disabled || pressed) && styles.dim]}>
        {recent ? <ThemedText themeColor="textSecondary" style={styles.close}>×</ThemedText>
          : <DiscoveryIcon name="saved" color={SignupColors.accent} size={23} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  link: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16 },
  photo: { width: 68, aspectRatio: 1, borderRadius: 16 },
  info: { flex: 1, gap: 2 },
  name: { fontWeight: '700', letterSpacing: -0.3 },
  date: { fontSize: 12, lineHeight: 18 },
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  close: { fontSize: 26, lineHeight: 32, fontWeight: '400' },
  dim: { opacity: 0.45 },
});
