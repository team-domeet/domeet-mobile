import { parseInvitationLink, setPendingInvitation } from '@/features/groups/invitation-link';

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  if (!/^domeetmobile:\/\/invite(?:[/?#]|$)/i.test(path)) return path;
  setPendingInvitation(parseInvitationLink(path) ?? '');
  // 로그인 전이면 초대 화면이 로그인으로 보낸 뒤 다시 이어 받는다.
  return '/invitation';
}
