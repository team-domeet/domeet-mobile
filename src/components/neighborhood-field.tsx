import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { SignupColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  value?: string;
  disabled: boolean;
  expanded: boolean;
  onOpen: () => void;
  onboarding?: boolean;
};

export function NeighborhoodField({ value, disabled, expanded, onOpen, onboarding }: Props) {
  const theme = useTheme();
  const backgroundColor = onboarding ? SignupColors.fieldBackground : theme.backgroundElement;
  const color = onboarding ? SignupColors.text : theme.text;
  const muted = onboarding ? SignupColors.secondaryText : theme.textSecondary;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={value ? '동네 변경, ' + value : '동네 선택'}
      accessibilityState={{ expanded, disabled }} disabled={disabled}
      onPress={() => { Keyboard.dismiss(); onOpen(); }}
      style={({ pressed }) => [styles.field, { backgroundColor }, pressed && styles.pressed]}>
      <Text style={[styles.value, { color: value ? color : muted }]}>{value || '동네를 선택해 주세요'}</Text>
      <View style={styles.arrow}>
        <DiscoveryIcon name="down" size={16} color={muted} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 11 },
  value: { flex: 1, fontSize: 16, lineHeight: 23 },
  arrow: { transform: [{ rotate: '-90deg' }] },
  pressed: { opacity: 0.7 },
});
