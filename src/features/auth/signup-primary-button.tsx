import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { SignupColors } from '@/constants/theme';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function SignupPrimaryButton({ label, onPress, disabled, busy, style }: Props) {
  const unavailable = Boolean(disabled || busy);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: unavailable, busy }}
      disabled={unavailable}
      onPress={onPress}
      style={[styles.button, unavailable && styles.disabled, style]}>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: SignupColors.accent },
  disabled: { backgroundColor: SignupColors.disabledAction },
  label: { color: SignupColors.background, fontSize: 16, fontWeight: '700' },
});
