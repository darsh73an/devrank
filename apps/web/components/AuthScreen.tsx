import { ClerkFailed, ClerkLoading, SignIn, SignUp } from "@clerk/nextjs";
import { clerkConfigured, clerkRoutes } from "../lib/auth-config";
import { PublicNav } from "./nav/PublicNav";
import { Alert, Card, CardContent, Skeleton } from "./ui";
import { Icon } from "./ui/Icon";

export function AuthScreen({ mode }: { mode: "sign-in" | "sign-up" }) {
  const signingIn = mode === "sign-in";
  return (
    <>
      <PublicNav minimal />
      <main
        id="main-content"
        tabIndex={-1}
        className="auth-shell site-container grid gap-6 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:items-center md:gap-12"
      >
        <header className="page-heading mx-auto w-full max-w-md md:mx-0">
          <span className="icon-tile mb-3">
            <Icon name="lock" />
          </span>
          <h1>
            {signingIn ? "Sign in to DevRank" : "Create your DevRank account"}
          </h1>
          <p className="max-w-sm">
            {signingIn
              ? "Continue to your developer assessment or recruiting workspace."
              : "Build a verified developer profile, or join a recruiting workspace with an invitation."}
          </p>
        </header>
        <div className="auth-widget mx-auto max-w-md">
          {clerkConfigured ? (
            <>
              <ClerkLoading>
                <Card>
                  <CardContent className="space-y-3">
                    <Skeleton
                      className="h-6 w-1/2"
                      aria-label="Loading authentication"
                    />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </CardContent>
                </Card>
              </ClerkLoading>
              <ClerkFailed>
                <Alert variant="error">
                  Authentication is temporarily unavailable. Reload this page to
                  try again.
                </Alert>
              </ClerkFailed>
              {signingIn ? (
                <SignIn
                  path={clerkRoutes.signInUrl}
                  signUpUrl={clerkRoutes.signUpUrl}
                />
              ) : (
                <SignUp
                  path={clerkRoutes.signUpUrl}
                  signInUrl={clerkRoutes.signInUrl}
                />
              )}
            </>
          ) : (
            <Alert variant="warning">
              Authentication is unavailable. This deployment needs Clerk
              configuration.
            </Alert>
          )}
        </div>
      </main>
    </>
  );
}
