import { parseInvitationLink, setPendingInvitation } from '@/features/groups/invitation-link';

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  if (!/^domeetmobile:\/\/invite(?:[/?#]|$)/i.test(path)) return path;
  setPendingInvitation(parseInvitationLink(path) ?? '');
  return '/group-start';
}
