import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { SignupColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function AgeRange({ min, max, disabled, onChange }: {
  min: number; max: number; disabled: boolean; onChange: (min: number, max: number) => void;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const drag = useRef({ origin: 0, lower: true, tied: false });
  const position = (age: number) => (age - 19) / 41 * width;
  function adjust(lower: boolean, age: number) {
    if (disabled) return;
    if (lower) onChange(Math.max(19, Math.min(age, max)), max);
    else onChange(min, Math.min(60, Math.max(age, min)));
  }
  function move(x: number) {
    const age = 19 + Math.round(x / Math.max(1, width) * 41);
    if (drag.current.tied && age !== min) {
      drag.current.lower = age < min;
      drag.current.tied = false;
    }
    adjust(drag.current.lower, age);
  }
  function valueBox(lower: boolean) {
    const value = lower ? min : max;
    return <View accessible accessibilityRole="adjustable" accessibilityLabel={lower ? '최소 평균 연령' : '최대 평균 연령'}
      accessibilityState={{ disabled }} accessibilityValue={{ min: lower ? 19 : min, max: lower ? max : 60, now: value,
        text: value === 60 ? '60세 이상' : value + '세' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => adjust(lower, value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
      style={styles.value}>
      <View style={[styles.box, { borderColor: theme.backgroundSelected }]}>
        <ThemedText style={styles.number}>{value}{value === 60 && '+'}</ThemedText>
      </View>
      <ThemedText type="small">세</ThemedText>
    </View>;
  }
  return <View style={styles.row}>
    {valueBox(true)}
    <View style={styles.slider} hitSlop={{ left: 14, right: 14 }} onLayout={e => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => !disabled && width > 0}
      onResponderTerminationRequest={() => false}
      onResponderGrant={e => {
        const x = e.nativeEvent.locationX;
        drag.current = { origin: e.nativeEvent.pageX - x, lower: x <= (position(min) + position(max)) / 2, tied: min === max };
        move(x);
      }}
      onResponderMove={e => move(e.nativeEvent.pageX - drag.current.origin)}
      onResponderRelease={e => move(e.nativeEvent.pageX - drag.current.origin)}>
      <View pointerEvents="none" style={[styles.track, { backgroundColor: theme.backgroundSelected }]} />
      <View pointerEvents="none" style={[styles.track, { left: position(min), width: position(max) - position(min), backgroundColor: SignupColors.accent }]} />
      {[min, max].map((age, i) => <View key={i} pointerEvents="none" style={[styles.thumb, { left: position(age) - 10 }]} />)}
    </View>
    {valueBox(false)}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  value: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  box: { borderWidth: 1, borderRadius: 8, minWidth: 48, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  number: { fontSize: 16, fontWeight: '700' },
  slider: { flex: 1, height: 44, justifyContent: 'center' },
  track: { position: 'absolute', height: 5, width: '100%', borderRadius: 3 },
  thumb: { position: 'absolute', width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: SignupColors.accent, backgroundColor: 'white' },
});
