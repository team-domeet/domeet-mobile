import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { interestIcons } from '@/components/interest-grid';
import { SignupColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const coverRatio = 2;

export function DetailBackButton() {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="뒤로 가기" hitSlop={6}
      style={s.circle} onPress={() => router.canGoBack() ? router.back() : router.replace('/home')}>
      <Image accessible={false} source={require('@/assets/images/discovery/back.svg')} style={{ width: 24, height: 24 }} />
    </Pressable>
  );
}

export function SectionTitle({ title, count, action, label = '전체보기' }: {
  title: string; count?: number; action?: () => void; label?: string;
}) {
  const theme = useTheme();
  return <View style={s.row}>
    <Text style={[s.title, { color: theme.text }]}>{title} <Text style={s.orange}>{count}</Text></Text>
    {action && <Pressable hitSlop={8} accessibilityRole="button" onPress={action}>
      <Text style={s.meta}>{label}{label === '닫기' ? '' : ' ›'}</Text>
    </Pressable>}
  </View>;
}

/** 소개글이 없는 그룹에 동네·관심사·인원으로 만든 소개 문구 */
export function generatedIntro({ region, interests, memberCount }: { region: { name: string }; interests: { name: string }[]; memberCount: number }) {
  const names = interests.slice(0, 3).map(({ name }) => name);
  if (!names.length) return region.name + '에서 활동하는 ' + memberCount + '명의 그룹이에요.';
  const last = names[names.length - 1].charCodeAt(names[names.length - 1].length - 1);
  const particle = last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 === 0 ? '를' : '을';
  const list = names.join('·') + (interests.length > 3 ? ' 등' : '');
  return region.name + '에서 ' + list + (interests.length > 3 ? '을' : particle) + ' 좋아하는 ' + memberCount + '명의 그룹이에요.';
}

export function DetailView({ group, age, cover, more, children, actions, footer, emptyDescription, liked = false, saving, onLike, recent, error }: {
  group: { name: string; region: { name: string }; memberCount: number; description: string | null; interests: { name: string }[] };
  age?: number; cover: ReactNode; more: ReactNode; children: ReactNode; actions?: ReactNode;
  /** 지정하면 좋아요·신청 버튼 대신 이 하단 영역을 표시한다. null이면 하단 영역을 숨긴다. */
  footer?: ReactNode;
  /** 소개글이 없을 때 자동 소개 문구 대신 보여줄 요소 */
  emptyDescription?: ReactNode;
  liked?: boolean; saving?: boolean; onLike?: () => void; error?: string;
  recent?: { uri: string; caption: string; date: string; body: string }[];
}) {
  const theme = useTheme();
  const inset = useSafeAreaInsets();
  const [viewer, setViewer] = useState<number>();
  const { width } = useWindowDimensions();
  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <ScrollView contentInsetAdjustmentBehavior="never">
      <View>
        {cover}
        <View pointerEvents="box-none" style={[s.nav, { top: inset.top + 6 }]}>
          <DetailBackButton />
          {more}
        </View>
      </View>
      <View style={[s.body, { backgroundColor: theme.background }]}>
        <View style={s.row}>
          <Text accessibilityRole="header" style={[s.name, { color: theme.text }]}>{group.name}</Text>
          <View style={s.place}><DiscoveryIcon name="pin" size={15} color="#64748B" />
            <Text style={[s.meta, { flexShrink: 1 }]}>{group.region.name}</Text></View>
        </View>
        <Text style={s.meta}>{group.memberCount}명{age ? '  ·  평균 '+age+'세' : ''}</Text>
        {group.description ? <Text style={[s.description, { color: theme.textSecondary }]}>{group.description}</Text>
          : emptyDescription ?? <Text style={[s.description, s.generated]}>{generatedIntro(group)}</Text>}
        {children}
        {!!group.interests.length && <>
          <SectionTitle title="만나면 이런 거 하고 싶어요" />
          <View style={s.tags}>{group.interests.map(({ name }) =>
            <Text key={name} style={[s.tag, { color: theme.text }]}>{interestIcons.get(name) ?? '✨'}  {name}</Text>)}</View>
        </>}
        {recent && recent.length > 0 && <>
          <SectionTitle title="우리의 일상" action={() => setViewer(0)} />
          <View style={s.grid}>
            {recent.slice(0, 4).map(({ uri, caption, date }, i) => (
              <Pressable key={uri} accessibilityRole="button" onPress={() => setViewer(i)}
                style={({ pressed }) => [s.post, pressed && { opacity: 0.75 }]}>
                <Image source={uri} style={[s.thumbnail, { backgroundColor: theme.backgroundElement }]} />
                <Text numberOfLines={2} style={[s.caption, { color: theme.text }]}>{caption}</Text>
                <Text style={s.date}>{date}</Text>
              </Pressable>
            ))}
          </View>
          {viewer !== undefined && <Modal onRequestClose={() => setViewer(undefined)} animationType="slide">
            <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: inset.top }}>
              <View style={{ paddingHorizontal: 18 }}>
                <SectionTitle title="우리의 일상" label="닫기" action={() => setViewer(undefined)} />
              </View>
              <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
                contentOffset={{ x: viewer * width, y: 0 }}>
                {recent.map((item, i) => (
                  <ScrollView key={item.uri} style={{ width }} contentContainerStyle={{ paddingBottom: inset.bottom + 24 }}>
                    <Image source={item.uri} style={{ width, aspectRatio: 2, backgroundColor: theme.backgroundElement }} />
                    <View style={{ padding: 18, gap: 8 }}>
                      <View style={s.row}>
                        <Text style={s.meta}>{group.name} · {item.date}</Text>
                        <Text style={s.meta}>{i + 1} / {recent.length}</Text>
                      </View>
                      <Text style={[s.caption, { color: theme.text, fontSize: 18, lineHeight: 26 }]}>{item.caption}</Text>
                      <Text style={{ color: theme.textSecondary, fontSize: 15, lineHeight: 23 }}>{item.body}</Text>
                    </View>
                  </ScrollView>
                ))}
              </ScrollView>
            </View>
          </Modal>}
        </>}
      </View>
    </ScrollView>
    {!!error && <Text accessibilityRole="alert" style={s.orange}>{error}</Text>}
    {footer !== undefined ? footer !== null && <View style={[s.footer,{paddingBottom:Math.max(12,inset.bottom)}]}>{footer}</View>
    : <View style={[s.footer,{paddingBottom:Math.max(12,inset.bottom)}]}>
      <Pressable accessibilityRole="button" accessibilityState={{selected:liked,disabled:saving}} disabled={saving} onPress={onLike} style={s.like}>
        <DiscoveryIcon name={liked?'saved':'heart'} color={liked?SignupColors.accent:'#242833'} size={21}/>
        <Text style={{fontWeight:'600',color:'#242833'}}>좋아요</Text>
      </Pressable>
      <View style={{flex:1.8,justifyContent:'center'}}>{actions}</View>
    </View>}
  </View>;
}

const s = StyleSheet.create({
  nav:{position:'absolute',left:16,right:16,flexDirection:'row',justifyContent:'space-between'},
  circle:{width:40,height:40,borderRadius:20,alignItems:'center',justifyContent:'center',backgroundColor:'#0008'},
  body:{marginTop:-20,borderTopLeftRadius:22,borderTopRightRadius:22,padding:18,paddingBottom:32},
  row:{flexDirection:'row',alignItems:'center',gap:9,justifyContent:'space-between'},
  name:{flex:1,fontSize:23,fontWeight:'800',letterSpacing:-0.8,marginBottom:5},
  place:{maxWidth:'45%',flexDirection:'row',alignItems:'center',gap:4},
  meta:{fontSize:13,color:'#748298',lineHeight:19},
  description:{fontSize:15,lineHeight:23,marginTop:15},
  title:{flex:1,fontSize:17,fontWeight:'700',letterSpacing:-0.5,marginVertical:14},
  orange:{color:SignupColors.accent},
  generated:{color:'#94A3B8'},
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
  post: { width: '48.5%' },
  thumbnail: { width: '100%', aspectRatio: 1.4, borderRadius: 13 },
  caption: { fontSize: 14, fontWeight: '600', lineHeight: 20, letterSpacing: -0.35, marginTop: 7 },
  date: { fontSize: 12, color: '#748298', marginTop: 3 },
  tags:{flexDirection:'row',flexWrap:'wrap',gap:7},
  tag:{borderWidth:1,borderColor:'#E6E9EE',paddingHorizontal:12,paddingVertical:8,borderRadius:22,fontSize:13},
  footer:{flexDirection:'row',gap:10,padding:14,borderTopWidth:StyleSheet.hairlineWidth,borderColor:'#ddd'},
  like:{flex:1,minHeight:52,flexDirection:'row',justifyContent:'center',alignItems:'center',gap:6,backgroundColor:'#F5F6F8',borderRadius:15},
});
