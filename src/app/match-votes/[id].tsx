import { Image } from 'expo-image';
import { Link, Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SettingsButton as Button, SettingsHeader } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { getGroupDetail, getMyGroups, type GroupDetail } from '@/features/groups/group-api';
import { GroupPhoto } from '@/features/groups/group-photo';
import { getMatchVoteStatus, MatchingRequestError, submitMatchVote, type MatchVoteStatus, type VoteChoice } from '@/features/matching/matching-api';
import { openMatchChat } from '@/features/matching/open-match-chat';
import { withParticle } from '@/features/matching/particle';

type Snapshot = { vote: MatchVoteStatus; receivedAt: number };
type VoteGroup = MatchVoteStatus['groups'][number];
type GroupInfo = { myGroupIds: number[] | null; details: Record<number, GroupDetail> };

const ink = '#151B28';
const muted = '#687587';

export default function MatchVoteRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, refreshSession, refreshStatus } = useMemberSession();
  const matchId = typeof id === 'string' && /^[1-9][0-9]*$/.test(id) ? Number(id) : NaN;
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  const ready = Number.isSafeInteger(matchId) && session?.type === 'authenticated';
  return (
    <ThemedView style={styles.screen}>
      {!ready && <SettingsHeader title="매칭 투표" />}
      <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
        {!Number.isSafeInteger(matchId) ? <ThemedText style={styles.message}>올바르지 않은 투표예요.</ThemedText> :
          session?.type === 'authenticated' ? (
            <MatchVote key={`${session.accessToken}:${matchId}`} token={session.accessToken}
              matchId={matchId} refreshSession={refreshSession} />
          ) : refreshStatus === 'failed' ? (
            <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
          ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
      </SafeAreaView>
    </ThemedView>
  );
}

function MatchVote({ token, matchId, refreshSession }: {
  token: string;
  matchId: number;
  refreshSession: () => Promise<void>;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [info, setInfo] = useState<GroupInfo>({ myGroupIds: null, details: {} });
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useRef<((choice?: VoteChoice) => void) | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    let request: AbortController | null = null;

    run.current = (choice) => {
      if (request) return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 12_000);
      setBusy(true);
      setError('');
      void (async () => {
        let submissionError = '';
        if (choice) {
          try {
            await submitMatchVote(token, matchId, choice, controller.signal);
          } catch (cause) {
            if (cause instanceof MatchingRequestError && cause.status === 401) throw cause;
            submissionError = cause instanceof MatchingRequestError && cause.status === 403
              ? '현재 이 투표에 참여할 수 없어요.'
              : '투표 변경 결과를 확인하지 못했어요. 최신 상태를 확인해 주세요.';
          }
        }
        const vote = await getMatchVoteStatus(token, matchId, controller.signal);
        if (active) {
          const receivedAt = Date.now();
          setSnapshot({ vote, receivedAt });
          setNow(receivedAt);
          setError(submissionError);
        }
      })().catch((cause: unknown) => {
        if (!active) return;
        setSnapshot(undefined);
        if (cause instanceof MatchingRequestError && cause.status === 401) {
          void refreshSession();
        }
        setError(cause instanceof MatchingRequestError && (cause.status === 403 || cause.status === 404)
          ? '이 투표를 볼 수 없어요.' : '투표 현황을 불러오지 못했어요. 다시 시도해 주세요.');
      }).finally(() => {
        clearTimeout(timeout);
        request = null;
        if (active) setBusy(false);
      });
    };
    run.current();
    const refresh = setInterval(() => {
      if (AppState.currentState === 'active') run.current?.();
    }, 10_000);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') run.current?.();
    });
    const tick = setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      active = false;
      clearInterval(refresh);
      clearInterval(tick);
      appState.remove();
      request?.abort();
      run.current = null;
    };
  }, [matchId, refreshSession, token]));

  // 투표 응답에는 어느 쪽이 내 그룹인지와 사진·동네가 없어 내 그룹 목록과 그룹 상세로 보충한다.
  const groupKey = snapshot?.vote.groups.map((group) => group.groupId).join(',') ?? '';
  useEffect(() => {
    if (!groupKey) return;
    const controller = new AbortController();
    const ids = groupKey.split(',').map(Number);
    void Promise.allSettled([getMyGroups(token, controller.signal), ...ids.map((id) => getGroupDetail(token, id, controller.signal))])
      .then(([mine, ...details]) => {
        if (controller.signal.aborted) return;
        const found: Record<number, GroupDetail> = {};
        details.forEach((result, index) => { if (result.status === 'fulfilled') found[ids[index]] = result.value; });
        setInfo({ myGroupIds: mine.status === 'fulfilled' ? mine.value.groups.map((group) => group.groupId) : null, details: found });
      });
    return () => controller.abort();
  }, [groupKey, token]);

  const vote = snapshot?.vote;
  if (!vote) return <>
    <SettingsHeader title="매칭 투표" />
    <View style={styles.status}>
      {error ? <>
        <Text accessibilityRole="alert" style={styles.message}>{error}</Text>
        <Button title="다시 시도" disabled={busy} onPress={() => run.current?.()} />
      </> : <ActivityIndicator accessibilityLabel="투표 현황 불러오는 중" />}
    </View>
  </>;

  const seconds = Math.max(0, vote.remainingSeconds - Math.floor(Math.max(0, now - snapshot.receivedAt) / 1000));
  const mine = info.myGroupIds ? vote.groups.find((group) => info.myGroupIds?.includes(group.groupId)) : undefined;
  const other = mine ? vote.groups.find((group) => group !== mine) : undefined;
  const ordered = mine && other ? [mine, other] : vote.groups;
  const name = (group?: VoteGroup) => group?.groupName ?? info.details[group?.groupId ?? 0]?.name ?? '상대 그룹';

  if (vote.status === 'MATCHED') return <MatchedView token={token} matchId={matchId} groups={ordered} info={info} name={name} />;
  if (vote.status !== 'VOTING') {
    return <ResultView title={vote.status === 'FAILED' ? '매칭 투표가 종료됐어요' : '매칭이 종료됐어요'} home
      target={other ? name(other) : undefined}
      lead={vote.status === 'FAILED' ? '의 매칭이 성사되지 않았어요.' : '의 매칭이 종료됐어요.'}
      detail={vote.status === 'FAILED' ? '양쪽 그룹의 찬성 조건이 채워지지 않았어요.' : undefined} />;
  }
  if (seconds === 0) {
    return <ResultView title="투표가 마감됐어요" detail="결과를 확인하고 있어요. 잠시만 기다려 주세요." />;
  }

  const canVote = vote.canVote;
  const featured = other ?? vote.groups[vote.groups.length - 1];
  const detail = info.details[featured.groupId];
  return <>
    <SettingsHeader title="매칭 투표" />
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.timer}>
        <View style={styles.timerLabel}>
          <Image accessible={false} source={require('@/assets/images/matching/clock.svg')} tintColor="#8A6F6A" style={styles.smallIcon} />
          <Text style={styles.timerCaption}>남은 시간</Text>
        </View>
        <Text accessibilityRole="timer" style={styles.timerValue}>{formatRemaining(seconds)}</Text>
      </View>

      <View style={styles.featured}>
        <GroupPhoto groupId={featured.groupId} photoKey={detail?.profileImageKey ?? null} name={name(featured)} token={token} style={styles.featuredPhoto} />
        <View style={styles.featuredBody}>
          <View style={styles.featuredHead}>
            <Text style={styles.featuredName} numberOfLines={1}>{name(featured)}</Text>
            <Link href={{ pathname: '/groups/[id]', params: { id: String(featured.groupId) } }} asChild>
              <Pressable accessibilityRole="link" style={styles.pill}><Text style={styles.pillText}>그룹 소개 ›</Text></Pressable>
            </Link>
          </View>
          {!!detail && <Text style={styles.meta}>{detail.region.name} · {detail.memberCount}명</Text>}
          {!!(featured.groupDescription ?? detail?.description) &&
            <Text style={styles.meta} numberOfLines={2}>{featured.groupDescription ?? detail?.description}</Text>}
        </View>
      </View>

      <View style={styles.separator} />
      <SectionHead title="그룹별 투표 현황" hint="각 그룹 절반 이상 찬성 시 매칭돼요." />
      {ordered.map((group, index) => <View key={group.groupId}>
        {index > 0 && <View style={styles.separator} />}
        <Progress group={group} name={name(group)}
          label={mine && other ? (group === mine ? '우리 그룹' : '상대 그룹') : undefined} />
      </View>)}

      <View style={styles.separator} />
      {canVote ? <>
        <SectionHead title="내 투표" hint="투표 종료 전까지 변경할 수 있어요." />
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <View style={styles.choices}>
          {(['APPROVE', 'REJECT'] as const).map((choice) => {
            const selected = vote.myChoice === choice;
            return <Pressable key={choice} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: busy }}
              disabled={busy || selected} onPress={() => run.current?.(choice)}
              style={({ pressed }) => [styles.choice, selected && styles.selected, pressed && { opacity: 0.7 }]}>
              <Image accessible={false} tintColor={selected ? '#FFFFFF' : ink} style={styles.choiceIcon}
                source={choice === 'APPROVE' ? require('@/assets/images/matching/thumb-up.svg') : require('@/assets/images/matching/thumb-down.svg')} />
              <Text style={[styles.choiceText, selected && { color: '#FFFFFF' }]}>{choice === 'APPROVE' ? '찬성' : '반대'}</Text>
            </Pressable>;
          })}
        </View>
      </> : <Text style={styles.meta}>현재 투표는 현황만 확인할 수 있어요.</Text>}
    </ScrollView>
  </>;
}

function formatRemaining(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours > 0 ? `${hours}시간 ${minutes}분` : `${minutes}분 ${seconds % 60}초`;
}

function SectionHead({ title, hint }: { title: string; hint: string }) {
  return <View style={styles.sectionHead}>
    <Text style={styles.sectionTitle}>{title}</Text>
    <Text style={styles.hint}>{hint}</Text>
  </View>;
}

function Progress({ group, name, label }: { group: VoteGroup; name: string; label?: string }) {
  const required = Math.ceil(group.eligibleVoterCount / 2);
  const reached = group.eligibleVoterCount > 0 && group.approveCount >= required;
  const ratio = group.eligibleVoterCount > 0 ? Math.min(1, group.approveCount / group.eligibleVoterCount) : 0;
  return <View style={styles.progress} accessible
    accessibilityLabel={`${label ? label + ' ' : ''}${name}, 유효 투표자 ${group.eligibleVoterCount}명 중 ${group.approveCount}명 찬성${reached ? ', 통과' : ''}`}>
    {!!label && <Text style={styles.hint}>{label}</Text>}
    <View style={styles.progressHead}>
      <Text style={styles.progressName} numberOfLines={1}>{name}</Text>
      <Text style={styles.count}><Text style={styles.countStrong}>{group.approveCount}</Text>/{group.eligibleVoterCount}명 찬성</Text>
      {reached && <View style={styles.passed}>
        <View style={styles.reached}>
          <Image accessible={false} source={require('@/assets/images/matching/check.svg')} tintColor="#FFFFFF" style={styles.reachedIcon} />
        </View>
        <Text style={styles.passedText}>통과!</Text>
      </View>}
    </View>
    <View style={styles.track}><View style={[styles.fill, { width: `${ratio * 100}%` }]} /></View>
  </View>;
}

const confetti = [
  { top: 70, left: 60, rotate: '35deg', color: '#FF8A73', w: 10, h: 18 },
  { top: 40, left: 270, rotate: '-25deg', color: '#FF6247', w: 12, h: 26 },
  { top: 150, left: 30, rotate: '60deg', color: '#FFB4A6', w: 8, h: 14 },
  { top: 180, left: 300, rotate: '20deg', color: '#C6CDD8', w: 8, h: 14 },
  { top: 120, left: 250, rotate: '-50deg', color: '#FFB4A6', w: 8, h: 16 },
  { top: 230, left: 50, rotate: '-20deg', color: '#C6CDD8', w: 7, h: 12 },
] as const;

function MatchedView({ token, matchId, groups, info, name }: {
  token: string; matchId: number; groups: VoteGroup[]; info: GroupInfo; name: (group?: VoteGroup) => string;
}) {
  return <>
    <SettingsHeader title="" />
    <ScrollView contentContainerStyle={styles.result}>
      <View style={styles.celebrate}>
        {confetti.map((piece, index) => <View key={index} style={{ position: 'absolute', top: piece.top, left: piece.left, width: piece.w,
          height: piece.h, borderRadius: 3, backgroundColor: piece.color, transform: [{ rotate: piece.rotate }] }} />)}
        <View style={styles.halo}>
          <View style={styles.ring}>
            <Image accessible={false} source={require('@/assets/images/matching/check.svg')} tintColor={SignupColors.accent} style={styles.ringIcon} />
          </View>
        </View>
      </View>
      <Text accessibilityRole="header" style={styles.resultTitle}>매칭이 <Text style={{ color: SignupColors.accent }}>성사됐어요!</Text></Text>
      <Text style={styles.resultBody}>두 그룹이 서로를 선택했어요.{'\n'}이제 서로 알아갈 시간이에요.</Text>
      <View style={styles.pair}>
        {groups.slice(0, 2).map((group, index) => <View key={group.groupId} style={styles.pairItem}>
          <View style={styles.pairPhotoWrap}>
            <GroupPhoto groupId={group.groupId} photoKey={info.details[group.groupId]?.profileImageKey ?? null} name={name(group)}
              token={token} style={styles.pairPhoto} />
          </View>
          <View style={[styles.chip, index === 1 && { backgroundColor: '#FFF1ED' }]}>
            <Text style={styles.chipText} numberOfLines={1}>{name(group)}</Text>
          </View>
        </View>)}
        <View style={styles.cross}>
          <Image accessible={false} source={require('@/assets/images/matching/close.svg')} tintColor={SignupColors.accent} style={styles.crossIcon} />
        </View>
      </View>
      <View style={styles.infoBox}>
        <View style={styles.infoIcon}>
          <Image accessible={false} source={require('@/assets/images/discovery/people.svg')} tintColor={SignupColors.accent} style={styles.peopleIcon} />
        </View>
        <Text style={styles.infoText}>이제 두 그룹이 공식 채팅방에서{'\n'}함께 대화를 시작할 수 있어요.</Text>
      </View>
    </ScrollView>
    <Footer label="채팅방 입장하기" onPress={() => void openMatchChat(token, matchId)} />
  </>;
}

function ResultView({ title, target, lead, detail, home }: {
  title: string; target?: string; lead?: string; detail?: string; home?: boolean;
}) {
  return <>
    <SettingsHeader title="" />
    <View style={styles.ended}>
      <View style={styles.grayHalo}>
        <Image accessible={false} source={require('@/assets/images/matching/clock.svg')} tintColor="#6B7280" style={styles.grayIcon} />
      </View>
      <Text accessibilityRole="header" style={styles.resultTitle}>{title}</Text>
      {!!target && !!lead && <Text style={styles.resultLead}>
        <Text style={{ color: SignupColors.accent, fontWeight: '700' }}>{target}</Text>
        {withParticle(target, '과', '와').slice(target.length)}{lead}
      </Text>}
      {!!detail && <Text style={styles.resultBody}>{detail}</Text>}
    </View>
    {home && <Footer label="다른 그룹 둘러보기" onPress={() => router.replace('/home')} />}
  </>;
}

function Footer({ label, onPress }: { label: string; onPress: () => void }) {
  return <View style={styles.footer}>
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.cta, pressed && { opacity: 0.8 }]}>
      <Text style={styles.ctaText}>{label}  ›</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  status: { flex: 1, padding: 20, gap: 12, justifyContent: 'center' },
  message: { textAlign: 'center', color: ink, fontSize: 15 },
  content: { paddingHorizontal: 20, paddingBottom: 32, gap: 18 },
  timer: { alignItems: 'center', gap: 4, paddingTop: 12 },
  timerLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  smallIcon: { width: 18, height: 18 },
  timerCaption: { color: muted, fontSize: 15 },
  timerValue: { color: ink, fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  featured: { flexDirection: 'row', gap: 14, marginTop: 6 },
  featuredPhoto: { width: 96, height: 96, aspectRatio: 1, borderRadius: 14 },
  featuredBody: { flex: 1, gap: 5 },
  featuredHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  featuredName: { flex: 1, color: ink, fontSize: 19, fontWeight: '800' },
  pill: { borderWidth: 1, borderColor: '#E3E6EB', borderRadius: 16, paddingHorizontal: 11, paddingVertical: 6, backgroundColor: '#F8F9FA' },
  pillText: { color: ink, fontSize: 13, fontWeight: '600' },
  meta: { color: muted, fontSize: 14, lineHeight: 20 },
  separator: { height: 1, backgroundColor: '#EEF0F3' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { color: ink, fontSize: 17, fontWeight: '800' },
  hint: { color: '#8A94A6', fontSize: 13 },
  progress: { gap: 8, paddingVertical: 4 },
  progressHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressName: { flex: 1, color: ink, fontSize: 19, fontWeight: '800' },
  count: { color: muted, fontSize: 15 },
  countStrong: { color: ink, fontSize: 22, fontWeight: '700' },
  reached: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#22A45D', alignItems: 'center', justifyContent: 'center' },
  reachedIcon: { width: 13, height: 13 },
  passed: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  passedText: { color: '#1E8E50', fontSize: 14, fontWeight: '700' },
  track: { height: 10, borderRadius: 5, backgroundColor: '#EEF0F3', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5, backgroundColor: SignupColors.accent },
  error: { color: SignupColors.accentText, fontSize: 14 },
  choices: { flexDirection: 'row', gap: 12 },
  choice: { flex: 1, minHeight: 64, borderRadius: 16, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F5F7' },
  selected: { backgroundColor: SignupColors.accent },
  choiceIcon: { width: 24, height: 24 },
  choiceText: { color: ink, fontSize: 17, fontWeight: '700' },
  result: { paddingHorizontal: 24, paddingBottom: 24, alignItems: 'center', gap: 12 },
  celebrate: { width: 340, height: 250, alignItems: 'center', justifyContent: 'center' },
  halo: { width: 150, height: 150, borderRadius: 75, backgroundColor: '#FFF1ED', alignItems: 'center', justifyContent: 'center' },
  ring: { width: 84, height: 84, borderRadius: 42, borderWidth: 4, borderColor: SignupColors.accent, alignItems: 'center', justifyContent: 'center' },
  ringIcon: { width: 40, height: 40 },
  resultTitle: { color: ink, fontSize: 28, fontWeight: '800', textAlign: 'center' },
  resultLead: { color: '#4D596B', fontSize: 17, textAlign: 'center', lineHeight: 25 },
  resultBody: { color: muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  pair: { flexDirection: 'row', justifyContent: 'center', marginTop: 20 },
  pairItem: { alignItems: 'center', marginHorizontal: -6 },
  pairPhotoWrap: { width: 132, height: 132, borderRadius: 66, padding: 5, backgroundColor: '#FFFFFF',
    shadowColor: '#FF6247', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  pairPhoto: { width: '100%', height: '100%', aspectRatio: 1, borderRadius: 61 },
  chip: { marginTop: -14, maxWidth: 130, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: '#EEF2F7' },
  chipText: { color: ink, fontSize: 14, fontWeight: '600' },
  cross: { position: 'absolute', top: 44, alignSelf: 'center', width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 6, elevation: 4 },
  crossIcon: { width: 20, height: 20 },
  infoBox: { flexDirection: 'row', alignItems: 'center', gap: 14, alignSelf: 'stretch', marginTop: 20, padding: 16, borderRadius: 16, backgroundColor: '#F6F7F9' },
  infoIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#FFF1ED', alignItems: 'center', justifyContent: 'center' },
  peopleIcon: { width: 26, height: 26 },
  infoText: { flex: 1, color: '#4D596B', fontSize: 14, lineHeight: 21 },
  ended: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 12 },
  grayHalo: { width: 150, height: 150, borderRadius: 75, backgroundColor: '#F0F2F6', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  grayIcon: { width: 64, height: 64 },
  footer: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
  cta: { minHeight: 56, borderRadius: 28, backgroundColor: SignupColors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
});
