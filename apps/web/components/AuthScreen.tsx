import { ClerkFailed, ClerkLoading, SignIn, SignUp } from "@clerk/nextjs";
import { clerkConfigured, clerkRoutes } from "../lib/auth-config";
import { PublicNav } from "./nav/PublicNav";
import { Alert, Card, CardContent, Skeleton } from "./ui";
import { Icon } from "./ui/Icon";

export function AuthScreen({ mode }: { mode: "sign-in" | "sign-up" }) {
  const signingIn = mode === "sign-in";
  const intro = (
    <header className="page-heading">
      <span className="icon-tile mb-3">
        <Icon name="lock" />
      </span>
      <h1>
        {signingIn ? "Sign in to DevRank" : "Create your DevRank account"}
      </h1>
      <p className="max-w-sm">
        {signingIn
          ? "Continue to your developer assessment or recruiting workspace."
          : "Build your developer profile and start your assessment."}
      </p>
    </header>
  );
  return (
    <>
      <PublicNav variant="minimal" />
      <main
        id="main-content"
        tabIndex={-1}
        className="auth-shell site-container grid py-8"
      >
        <div className="auth-panel ui-card">
          {!clerkConfigured && intro}
          <div className="auth-widget">
            {clerkConfigured ? (
              <>
                <ClerkLoading>
                  {intro}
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
                  {intro}
                  <Alert variant="error">
                    Authentication is temporarily unavailable. Reload this page
                    to try again.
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
        </div>
      </main>
    </>
  );
}
