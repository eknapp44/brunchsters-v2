import { DEFAULT_CALLBACK_PATH, safeCallbackPath } from '@brunchsters/shared';
import { signIn } from '@/auth';
import { LogoMark } from '@/components/art/LogoMark';
import { Button } from '@/components/ui/Button';
import { Eyebrow } from '@/components/ui/Eyebrow';
import { Hero } from '@/components/ui/Hero';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { SIGN_IN_WAY_BACK, signInProblem } from '@/lib/signInCopy';
import styles from './signIn.module.css';

async function googleSignIn(formData: FormData) {
  'use server';
  const callbackUrl = formData.get('callbackUrl');
  await signIn('google', { redirectTo: safeCallbackPath(callbackUrl) });
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const { callbackUrl, error } = await searchParams;
  const problem = signInProblem(error);

  return (
    <Hero>
      <LogoMark size={56} />
      <Eyebrow>Welcome</Eyebrow>
      <h1>Your friends are hungry. Probably.</h1>
      <p>
        Plan brunch with the gang in 30 seconds. Pick a spot, pick a time, send it. We&apos;ll
        handle the rest.
      </p>
      {safeCallbackPath(callbackUrl) !== DEFAULT_CALLBACK_PATH && <p>{SIGN_IN_WAY_BACK}</p>}
      {problem !== undefined && <InlineAlert role="alert">{problem}</InlineAlert>}
      <form action={googleSignIn}>
        <input type="hidden" name="callbackUrl" value={safeCallbackPath(callbackUrl)} />
        <Button type="submit" variant="primary" size="lg" block>
          Sign in with Google
        </Button>
      </form>
      <small className={styles.note}>We never post for you. Promise.</small>
    </Hero>
  );
}
