import NextAuth, { type DefaultSession } from 'next-auth';
import Google from 'next-auth/providers/google';

declare module 'next-auth' {
  interface Session {
    user: {
      googleId?: string;
    } & DefaultSession['user'];
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Google({
      clientId: (
        process.env.AUTH_GOOGLE_ID ||
        process.env.GOOGLE_CLIENT_ID ||
        ''
      ).trim(),
      clientSecret: (
        process.env.AUTH_GOOGLE_SECRET ||
        process.env.GOOGLE_CLIENT_SECRET ||
        ''
      ).trim(),
    }),
  ],
  secret: (
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    'spendguard-enterprise-secret-2026'
  ).trim(),
  trustHost: true,
  pages: {
    signIn: '/',
    error: '/',
  },
  callbacks: {
    async jwt({ token, profile, account }) {
      const profileSub =
        typeof profile?.sub === 'string' ? profile.sub : undefined;
      const accountId =
        typeof account?.providerAccountId === 'string'
          ? account.providerAccountId
          : undefined;
      const profilePicture =
        typeof (profile as { picture?: unknown } | undefined)?.picture ===
        'string'
          ? (profile as { picture: string }).picture
          : undefined;

      if (profileSub || accountId) {
        token.googleId = profileSub || accountId;
      } else if (!token.googleId && token.sub) {
        token.googleId = token.sub;
      }

      if (profilePicture) {
        token.picture = profilePicture;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.email = token.email ?? session.user.email;
        session.user.name = token.name ?? session.user.name;
        session.user.image =
          typeof token.picture === 'string'
            ? token.picture
            : session.user.image;
        session.user.googleId =
          typeof token.googleId === 'string'
            ? token.googleId
            : typeof token.sub === 'string'
              ? token.sub
              : undefined;
      }
      return session;
    },
  },
});
