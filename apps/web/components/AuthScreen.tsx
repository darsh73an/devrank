import { ClerkFailed, ClerkLoading, SignIn, SignUp } from "@clerk/nextjs";
import { clerkConfigured, clerkRoutes } from "../lib/auth-config";
import { PublicNav } from "./nav/PublicNav";
import { Alert, Skeleton } from "./ui";

export function AuthScreen({ mode }: { mode: "sign-in" | "sign-up" }) {
  const signingIn = mode === "sign-in";
  return (
    <>
      <PublicNav />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto grid max-w-md justify-items-center gap-4 px-2 py-8 sm:px-4 sm:py-12"
      >
        {clerkConfigured ? (
          <>
            <ClerkLoading>
              <Skeleton
                className="h-12 w-full"
                aria-label="Loading authentication"
              />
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
          <div className="w-full space-y-3 px-2">
            <h1 className="text-2xl">
              {signingIn ? "Sign in" : "Create an account"}
            </h1>
            <Alert variant="warning">
              Authentication is unavailable. This deployment needs Clerk
              configuration.
            </Alert>
          </div>
        )}
      </main>
    </>
  );
}
