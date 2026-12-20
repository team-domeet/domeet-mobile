import type { LinkAttempt, LinkProof, LinkProvider } from './social-link-api';
import { SocialLinkRequestError } from './social-link-api';

export async function authenticateSocialLink(provider: LinkProvider, attempt: LinkAttempt): Promise<LinkProof | null> {
  void provider;
  void attempt;
  throw new SocialLinkRequestError('BUILD_REQUIRED');
}
